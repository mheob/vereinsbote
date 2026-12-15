/*
 * The address cases of the date rules (Design 9.4, plan decision 11): the members who got no
 * automatic mail because of their address. Before the wave the logbook records them (`noAddress`,
 * with the reason: none, or one marked invalid); after it, the outbox skipped the entry for the
 * same reasons, the provider or the MIME check refused the recipient (automatic mails have no
 * attachments, so `resend.rejected` means the address there), or the mail came back as a hard
 * bounce. Other failures (a missing value, an unclear send) are no address case: the sending
 * overview and the admins' digest have them.
 *
 * `addressCases` lists the cases (the dashboard, the warnings). `warnAddressCases` tells the
 * responsibles of each area about every case once, in one mail per area and run: the logbook rows
 * are stamped (`reported_at`) in one statement as the warning's claim and given back when it
 * reached nobody, as the admins' digest stamps its entries. A case without address (none, or one
 * marked invalid) that the Sunday preview of its week named as „bitte anders gratulieren“ is only
 * stamped; a refusal or a bounce is warned about even then, since the preview could not know it
 * (Design 9.4: after the day for bounces and later refusals). A case of an occasion whose area no
 * longer sees the field of its rule is only stamped too, and `addressCases` leaves it out: its
 * day is the field's day and month (Design 6.3; ruling R22, the warning about the blocked day
 * names the problem). Names appear in the mail only; the activity log and the logs carry ids,
 * counts and codes.
 */
import { and, eq, gte, inArray, isNull, or } from 'drizzle-orm';

import { compareCodePoints } from '@/server/compare-code-points';
import { displayName } from '@/server/contacts/display-name';
import type { Db } from '@/server/db/client';
import { areas, contacts, dateRuleMails, occasions, outboxEntries } from '@/server/db/schema';
import type { NoticeWait } from '@/server/mail/notice-delivery';
import { deliverEach, deliverNotice, waitInMap } from '@/server/mail/notice-delivery';
import type { SystemMailer } from '@/server/mail/system-mailer';
import type { FieldAreas } from '@/server/occasions/occasions';
import { areaSeesField } from '@/server/occasions/occasions';
import { getState } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';

import type { DateField } from './limits';
import type { NoticeName } from './notice-name';
import { noticeNameOf } from './notice-name';
import type { PreviewMarker } from './preview-marker';
import { namedKey, previewMarkerKey, previewSundayOf } from './preview-marker';
import { areaResponsibles } from './responsibles';
import { addressWarningMail } from './warning-content';

/** The codes of a skipped entry whose member has no address or one marked invalid. */
const ADDRESS_SKIP_CODES: ReadonlySet<string> = new Set(['noEmail', 'invalidEmail']);

/**
 * The codes of a failed entry whose recipient was refused. Automatic mails have no attachments,
 * so `resend.rejected` means the address there.
 */
const ADDRESS_FAILURE_CODES: readonly string[] = [
	'graph.recipient',
	'mime.address',
	'resend.rejected',
];

/**
 * Why an entry ended without its mail because of the member's address: none (`noEmail`), one
 * marked invalid (`invalidEmail`), or a recipient the provider or the MIME check refused
 * (`rejected`).
 */
type AddressReason = 'invalidEmail' | 'noEmail' | 'rejected';

/** Why a member got no automatic mail because of the address; `bounced` after it went out. */
type AddressCaseReason = AddressReason | 'bounced';

/** A member who got no automatic mail because of the address, by base fields only. */
interface AddressCase {
	/** The logbook row of the case. */
	readonly rowId: string;
	/** The area of the occasion. */
	readonly areaId: string;
	readonly occasionId: string;
	readonly occasionName: string;
	/** The member; null when it is gone. */
	readonly contactId: string | null;
	/** The display name, from base fields only; empty when the member is gone. */
	readonly name: string;
	/** The occasion's date of the mail, `YYYY-MM-DD`. */
	readonly day: string;
	readonly reason: AddressCaseReason;
	/** When a warning (or the Sunday preview) named the case; null while none did. */
	readonly reportedAt: Date | null;
}

/**
 * A case with what only the server needs: its area's name, the key of its logbook row, whether
 * the area still sees the field of the occasion's rule, and what the warning names the member by
 * (ruling R27: never the address).
 */
interface CaseDetail extends AddressCase {
	readonly areaName: string;
	readonly contactKey: string;
	readonly year: number;
	readonly fieldSeen: boolean;
	/** The member in the warning: by name, else by member number; null when the member is gone. */
	readonly noticeName: NoticeName | null;
}

/** Which cases a list holds; without a condition every case. */
interface CaseFilter {
	/** Only the cases of this area. */
	readonly areaId?: string;
	/** Only the cases of this day and later, `YYYY-MM-DD`. */
	readonly since?: string;
	/** Only the cases no warning named yet. */
	readonly unreported?: boolean;
	/**
	 * Which areas see each protected member field (`getFieldAreas`), when the caller has read them
	 * already: the cases then need no read of their own.
	 */
	readonly fieldAreas?: FieldAreas;
}

/** The cases of one area, as a warning names them. */
interface AreaCases {
	readonly areaId: string;
	readonly areaName: string;
	readonly cases: readonly CaseDetail[];
}

/** What the warnings of one run share. */
interface WarningRun {
	readonly ctx: TickContext;
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	readonly mailer: SystemMailer;
	readonly now: Date;
	/** The start page. */
	readonly link: string;
}

/** The reasons the Sunday preview names: those it can know before the day. */
const NAMED_REASONS: ReadonlySet<AddressCaseReason> = new Set(['invalidEmail', 'noEmail']);

/**
 * Whether a skip code names the address, narrowed to its reason.
 *
 * @param code The code of a skipped entry.
 * @returns True for `noEmail` and `invalidEmail`.
 */
function isAddressSkip(code: string): code is 'invalidEmail' | 'noEmail' {
	return ADDRESS_SKIP_CODES.has(code);
}

/**
 * Why an entry ended without its mail because of the member's address.
 *
 * @param status The entry's status.
 * @param code The code it ended with, if any.
 * @returns The reason, or null when the entry did not end for the address.
 */
function addressReasonOf(status: string, code: string | null): AddressReason | null {
	if (code === null) return null;
	if (status === 'skipped') return isAddressSkip(code) ? code : null;
	return status === 'failed' && ADDRESS_FAILURE_CODES.includes(code) ? 'rejected' : null;
}

/** A logbook row of a case as the query reads it. */
interface CaseRow {
	readonly state: (typeof dateRuleMails.$inferSelect)['state'];
	readonly reason: (typeof dateRuleMails.$inferSelect)['reason'];
	readonly entryStatus: (typeof outboxEntries.$inferSelect)['status'] | null;
	readonly entryCode: string | null;
}

/**
 * Why a logbook row is a case.
 *
 * @param row The row with the status and code of its entry.
 * @returns The reason, or null when the row is no case.
 */
function caseReasonOf(row: Readonly<CaseRow>): AddressCaseReason | null {
	if (row.state === 'noAddress') return row.reason;
	if (row.state !== 'mail' || row.entryStatus === null) return null;
	if (row.entryStatus === 'bounced') return 'bounced';
	return addressReasonOf(row.entryStatus, row.entryCode);
}

/** An entry the outbox skipped because the member has no address or one marked invalid. */
const skippedForAddress = and(
	eq(outboxEntries.status, 'skipped'),
	inArray(outboxEntries.lastErrorCode, [...ADDRESS_SKIP_CODES]),
);
/** An entry that failed because the recipient was refused. */
const refusedRecipient = and(
	eq(outboxEntries.status, 'failed'),
	inArray(outboxEntries.lastErrorCode, [...ADDRESS_FAILURE_CODES]),
);
/** An entry that ended for the address after the wave. */
const endedForAddress = or(
	skippedForAddress,
	refusedRecipient,
	eq(outboxEntries.status, 'bounced'),
);
/** The rows that are cases: `caseReasonOf` in SQL. */
const isCase = or(
	eq(dateRuleMails.state, 'noAddress'),
	and(eq(dateRuleMails.state, 'mail'), endedForAddress),
);

/**
 * Orders cases by day, occasion and name; the ids keep equal names apart.
 *
 * @param a A case.
 * @param b Another case.
 * @returns The order.
 */
function byDayOccasionName(a: Readonly<AddressCase>, b: Readonly<AddressCase>): number {
	return (
		compareCodePoints(a.day, b.day) ||
		compareCodePoints(a.occasionName, b.occasionName) ||
		compareCodePoints(a.occasionId, b.occasionId) ||
		compareCodePoints(a.name, b.name) ||
		compareCodePoints(a.rowId, b.rowId)
	);
}

/**
 * The fields the areas of occasions still see, as `${areaId}|${field}`.
 *
 * @param db The database.
 * @param rows The areas and the fields of the occasions' rules.
 * @param fieldAreas Which areas see each protected member field, when the caller has read them.
 * @returns The pairs the areas see.
 */
// oxlint-disable-next-line max-params -- the rows and what the caller has read already
async function seenFields(
	db: Db,
	rows: readonly Readonly<{ areaId: string; dateField: DateField | null }>[],
	fieldAreas: FieldAreas | undefined,
): Promise<ReadonlySet<string>> {
	const pairs = new Map<string, { areaId: string; field: DateField }>();
	for (const { areaId, dateField } of rows) {
		if (dateField !== null) pairs.set(`${areaId}|${dateField}`, { areaId, field: dateField });
	}
	const seen = new Set<string>();
	for (const [key, { areaId, field }] of pairs) {
		// oxlint-disable-next-line no-await-in-loop -- one check per area and field, one after another
		if (await areaSeesField(db, areaId, field, fieldAreas)) seen.add(key);
	}
	return seen;
}

/**
 * The cases with what only the server needs, by day, occasion and name. The member is found by its
 * contact key, as the logbook keys it. Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param where Which cases.
 * @returns The cases.
 */
async function caseDetails(db: Db, where: Readonly<CaseFilter>): Promise<CaseDetail[]> {
	const rows = await db
		.select({
			areaId: occasions.areaId,
			areaName: areas.name,
			contactId: contacts.id,
			contactKey: dateRuleMails.contactKey,
			customerNumber: contacts.customerNumber,
			dateField: occasions.dateField,
			day: dateRuleMails.occasionDate,
			email: contacts.email,
			entryCode: outboxEntries.lastErrorCode,
			entryStatus: outboxEntries.status,
			firstName: contacts.firstName,
			lastName: contacts.lastName,
			memberNumber: contacts.memberNumber,
			occasionId: occasions.id,
			occasionName: occasions.name,
			organization: contacts.organization,
			reason: dateRuleMails.reason,
			reportedAt: dateRuleMails.reportedAt,
			rowId: dateRuleMails.id,
			state: dateRuleMails.state,
			year: dateRuleMails.year,
		})
		.from(dateRuleMails)
		.innerJoin(occasions, eq(occasions.id, dateRuleMails.occasionId))
		.innerJoin(areas, eq(areas.id, occasions.areaId))
		.leftJoin(outboxEntries, eq(outboxEntries.id, dateRuleMails.entryId))
		.leftJoin(
			contacts,
			and(eq(contacts.kind, 'member'), eq(contacts.contactKey, dateRuleMails.contactKey)),
		)
		.where(
			and(
				isCase,
				where.areaId === undefined ? undefined : eq(occasions.areaId, where.areaId),
				where.since === undefined ? undefined : gte(dateRuleMails.occasionDate, where.since),
				where.unreported === true ? isNull(dateRuleMails.reportedAt) : undefined,
			),
		);
	const seen = await seenFields(db, rows, where.fieldAreas);
	return rows
		.flatMap((row): CaseDetail[] => {
			const reason = caseReasonOf(row);
			if (reason === null) return [];
			return [
				{
					areaId: row.areaId,
					areaName: row.areaName,
					contactId: row.contactId,
					contactKey: row.contactKey,
					day: row.day,
					fieldSeen: seen.has(`${row.areaId}|${row.dateField}`),
					name: row.contactId === null ? '' : displayName(row).primary,
					noticeName: row.contactId === null ? null : noticeNameOf(row),
					occasionId: row.occasionId,
					occasionName: row.occasionName,
					reason,
					reportedAt: row.reportedAt,
					rowId: row.rowId,
					year: row.year,
				},
			];
		})
		.toSorted(byDayOccasionName);
}

/**
 * The members who got no automatic mail because of their address (Design 9.4), by day, occasion
 * and name, each with the reason and whether a warning named it. Names come from base fields
 * only. The cases of an occasion whose area no longer sees the field of its rule are left out:
 * their day is the field's day and month (Design 6.3). It has no authorization of its own: the
 * tick calls it, and the pages check the user's access to the area first. Never inside a
 * transaction.
 *
 * @param db The database.
 * @param where Only one area's cases, only those from a day on, only those no warning named; the
 *   areas that see each member field, when the caller has read them already.
 * @returns The cases.
 */
async function addressCases(db: Db, where: Readonly<CaseFilter>): Promise<AddressCase[]> {
	const details = await caseDetails(db, where);
	return details.flatMap(
		({
			areaName: _areaName,
			contactKey: _contactKey,
			fieldSeen,
			noticeName: _noticeName,
			year: _year,
			...one
		}): AddressCase[] => (fieldSeen ? [one] : []),
	);
}

/**
 * The cases by area, the areas by name.
 *
 * @param cases The cases.
 * @returns One entry per area, its cases in their order.
 */
function byArea(cases: readonly CaseDetail[]): AreaCases[] {
	const grouped = new Map<string, AreaCases>();
	for (const one of cases) {
		const area = grouped.get(one.areaId) ?? {
			areaId: one.areaId,
			areaName: one.areaName,
			cases: [],
		};
		grouped.set(one.areaId, { ...area, cases: [...area.cases, one] });
	}
	return [...grouped.values()].toSorted(
		(a, b) => compareCodePoints(a.areaName, b.areaName) || compareCodePoints(a.areaId, b.areaId),
	);
}

/**
 * The cases of an area that the Sunday preview of their week named as „bitte anders gratulieren“:
 * by the key of the logbook, for the reasons the preview can know.
 *
 * @param db The database.
 * @param area The area and its cases.
 * @returns The ids of their logbook rows.
 */
async function namedOnSunday(db: Db, area: Readonly<AreaCases>): Promise<Set<string>> {
	const markers = new Map<string, PreviewMarker | null>();
	const named = new Set<string>();
	for (const one of area.cases.filter(({ reason }) => NAMED_REASONS.has(reason))) {
		const key = previewMarkerKey(area.areaId, previewSundayOf(one.day));
		if (!markers.has(key)) {
			// oxlint-disable-next-line no-await-in-loop -- one marker per week, read once
			markers.set(key, await getState<PreviewMarker>(db, key));
		}
		if (markers.get(key)?.named.includes(namedKey(one)) === true) named.add(one.rowId);
	}
	return named;
}

/**
 * Stamps the cases no warning named yet with the instant of the run, in one statement.
 *
 * @param db The database.
 * @param cases The cases.
 * @param at The instant of the run.
 * @returns How many it stamped.
 */
async function stampReported(
	db: Db,
	cases: readonly Readonly<AddressCase>[],
	at: Date,
): Promise<number> {
	if (cases.length === 0) return 0;
	const rowIds = cases.map(({ rowId }) => rowId);
	const stamped = await db
		.update(dateRuleMails)
		.set({ reportedAt: at })
		.where(and(inArray(dateRuleMails.id, rowIds), isNull(dateRuleMails.reportedAt)))
		.returning({ id: dateRuleMails.id });
	return stamped.length;
}

/**
 * Takes the stamp of a run back from cases, so the next warning names them.
 *
 * @param db The database.
 * @param cases The cases.
 * @param at The instant of the run.
 */
async function releaseReported(
	db: Db,
	cases: readonly Readonly<AddressCase>[],
	at: Date,
): Promise<void> {
	const rowIds = cases.map(({ rowId }) => rowId);
	await db
		.update(dateRuleMails)
		.set({ reportedAt: null })
		.where(and(inArray(dateRuleMails.id, rowIds), eq(dateRuleMails.reportedAt, at)));
}

/**
 * Stamps the cases of an area that no warning names, without one: those of an occasion whose area
 * no longer sees the field of its rule (ruling R22) and those the Sunday preview of their week
 * named.
 *
 * @param run The run.
 * @param area The area and its cases no warning named.
 * @returns The other cases: those a warning has to name.
 */
async function stampSilent(
	run: Readonly<WarningRun>,
	area: Readonly<AreaCases>,
): Promise<CaseDetail[]> {
	const named = await namedOnSunday(run.ctx.db, area);
	const silent = ({ fieldSeen, rowId }: Readonly<CaseDetail>): boolean =>
		!fieldSeen || named.has(rowId);
	await stampReported(run.ctx.db, area.cases.filter(silent), run.now);
	return area.cases.filter((one) => !silent(one));
}

/**
 * The wait of an area's warning that reached nobody, in `date_rule_warning_retry`.
 *
 * @param run The run; the wait starts and is judged from its instant.
 * @param areaId The area.
 * @returns The wait.
 */
function retryWait(run: Readonly<WarningRun>, areaId: string): NoticeWait {
	return waitInMap(run.ctx.db, {
		map: 'date_rule_warning_retry',
		now: run.now,
		retryKey: `address:${areaId}`,
	});
}

/**
 * Warns the responsibles of an area about its cases (`deliverNotice`), unless an earlier try still
 * waits. The cases of a field the area no longer sees and those the Sunday preview named are
 * stamped only. The responsibles are read before the
 * other cases are claimed (stamped in one statement), so a failing read claims nothing; a warning
 * that reached nobody takes the stamps back.
 *
 * @param run The run.
 * @param area The area and its cases no warning named.
 */
async function warnArea(run: Readonly<WarningRun>, area: Readonly<AreaCases>): Promise<void> {
	const { db } = run.ctx;
	const wait = retryWait(run, area.areaId);
	if (await wait.isWaiting()) return;
	const cases = await stampSilent(run, area);
	if (cases.length === 0) return;
	const recipients = await areaResponsibles(db, area.areaId);
	await deliverNotice(db, {
		audit: {
			action: 'date_rules.address_warned',
			details: { cases: cases.length },
			target: `area:${area.areaId}`,
		},
		claim: async () => (await stampReported(db, cases, run.now)) > 0,
		giveBack: async () => releaseReported(db, cases, run.now),
		logLabel: 'date rule warning mail failed',
		mail: (recipient) => ({
			...addressWarningMail({
				areaName: area.areaName,
				cases,
				link: run.link,
				locale: recipient.locale,
				name: recipient.name,
			}),
			locale: recipient.locale,
			to: recipient.email,
		}),
		mailer: run.mailer,
		recipients,
		wait,
	});
}

/**
 * Warns the responsibles about the members who got no automatic mail because of their address
 * (Design 9.4, 9.5): per area one mail a run with every case no warning named yet (name,
 * occasion, day, reason), on the day itself or after it (a bounce, a later refusal). A case the
 * Sunday preview of its week named is only stamped. Not past the tick's deadline; the areas left
 * follow with the next run. A failing area does not stop the others.
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns Whether the deadline left areas.
 * @throws {AggregateError} When warnings failed; their cases are given back.
 */
async function warnAddressCases(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<{ moreWork: boolean }> {
	const run: WarningRun = {
		ctx,
		link: new URL('/', ctx.env.appUrl).toString(),
		mailer,
		now: ctx.now(),
	};
	const cases = await caseDetails(ctx.db, { unreported: true });
	return deliverEach(ctx, byArea(cases), {
		deliver: async (area) => warnArea(run, area),
		idOf: ({ areaId }) => areaId,
		label: 'date rule address warning failed',
	});
}

export { ADDRESS_FAILURE_CODES, addressCases, addressReasonOf, warnAddressCases };
export type { AddressCase, AddressCaseReason, AddressReason };
