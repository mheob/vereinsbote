/*
 * The waves of an occasion (Design 10.5, 11.1): the summary a user confirms, and the wave the
 * confirmation makes in one transaction: the template compiled at that moment, one outbox entry
 * per mail with its contacts, the attachments and the activity log. A problem of the template or
 * the selection refuses the wave before any entry exists. A second confirmation of the same flow
 * (`requestId`, derived by the server per flow, ruling R19) gets the wave of the first, marked as
 * existing, with the start the first confirmation gave it. A wave may have an event (sub-plan 6b,
 * Design 11): checked at the confirmation, its values compiled into the wave like brand values and
 * the event stored with it for the `.ics` of each mail.
 */
import type { SQL } from 'drizzle-orm';
import { and, count, eq, inArray, isNull, lte } from 'drizzle-orm';

import { UNSUBSCRIBE_URL_KEY } from '@/mail/placeholders/registry';
import type { CompiledMail } from '@/mail/render/compile';
import { fillMail } from '@/mail/render/fill';
import { writeAudit } from '@/server/audit/audit';
import type { Db } from '@/server/db/client';
import {
	attachments,
	mailConnections,
	occasions,
	outboxEntries,
	senders,
	waveContacts,
	waves,
} from '@/server/db/schema';
import {
	OccasionChangedError,
	OccasionInvalidError,
	OccasionNotFoundError,
} from '@/server/occasions/errors';
import type { OccasionRecord } from '@/server/occasions/occasions';
import { getOccasion } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import { assertArea } from '@/server/permissions/principal';
import { GRAPH_REQUEST_LIMIT_BYTES, graphRequestBytes } from '@/server/sending/mime';
import { estimateDays, inScope, quotaToday } from '@/server/sending/quota';
import { getTemplate } from '@/server/templates/templates';
import { standInUnsubscribeLink } from '@/server/unsubscribe/url';

import type { CompiledTemplate, TemplateProblem } from './compile-template';
import { compileTemplate, holdCompiledImages } from './compile-template';
import { WaveAttachmentsGoneError } from './errors';
import type { PlannedMail } from './merge';
import { planMails } from './merge';
import type { ExclusionReason, RecipientSelection, ShownExclusion } from './recipients';
import { resolveRecipients } from './recipients';
import type { ProbeFile, WaveEvent } from './wave-event';
import { checkedEvent, probeFiles } from './wave-event';

interface WaveSummaryInput {
	occasionId: string;
	selection: RecipientSelection;
	attachmentIds: readonly string[];
	/** The event of the wave as typed, checked with `checkEvent`; null for none. */
	event: WaveEvent | null;
}

/**
 * What a template or a selection lacks: no wave can be made with it. `compile`: the template does
 * not compile; `missingBrand`: a brand value it needs is not set; `occasionValues`: it uses
 * occasion values, which a manual occasion does not have (Design 7); `invoiceValues`: it uses
 * invoice values, which only an invoice occasion has; `eventMissing`: it uses event values and the
 * wave has no event; `eventValues` does not occur here (a manual wave fills them); `unsubscribe`:
 * it places the unsubscribe link for an occasion that sends none; `noRecipients`: the selection
 * leaves nobody.
 */
type WaveProblem = TemplateProblem | 'noRecipients';

/** The dialog before the confirmation (Design 10.5). */
interface WaveSummary {
	readonly mails: number;
	/** Addresses of a circular that get one mail for several contacts. */
	readonly merged: number;
	/** The excluded contacts by reason as the user may see them (ruling R10, `shown-reasons.ts`). */
	readonly excluded: Readonly<Record<ShownExclusion, number>>;
	readonly attachmentsBytes: number;
	/** Club days until the last mail goes, today the first; infinite when the reserve leaves none. */
	readonly estimatedDays: number;
	/** The sender is a Graph sender and a mail with all attachments exceeds its request (Design 6.4). */
	readonly graphTooLarge: boolean;
	/**
	 * Why no wave can be made, in the order the confirmation checks: `event` when the event does not
	 * pass `checkEvent` (the counts then hold without it), else the problem of the plan.
	 */
	readonly problem: WaveProblem | 'event' | null;
}

/** Why a confirmation made no wave; `event`: the event does not pass `checkEvent`. */
type WaveRefusal = WaveProblem | 'graphTooLarge' | 'scheduleOutOfRange' | 'event';

interface WaveConfirmation extends WaveSummaryInput {
	/** The key of the flow, which the page of the flow got from the server (ruling R19). */
	requestId: string;
	/** When the mails may go; null: at once. */
	notBefore: Date | null;
}

/** A wave of a flow: its mails, its start (null: at once) and whether an earlier confirmation made it. */
interface FlowWave {
	readonly waveId: string;
	readonly mails: number;
	readonly notBefore: Date | null;
	/** True when an earlier confirmation of the same flow made the wave. */
	readonly existing: boolean;
}

type ConfirmedWave = FlowWave | { refused: WaveRefusal };

/** The sender of an occasion as the summary needs it. */
interface WaveSender {
	readonly id: string;
	readonly email: string;
	readonly displayName: string;
	readonly replyTo: string | null;
	readonly provider: 'graph' | 'resend';
	/** What the daily limit counts: a Graph sender alone, a Resend connection as a whole. */
	readonly scope: `connection:${string}` | `sender:${string}`;
}

/** A file of the flow as the wave needs it. */
interface WaveAttachment {
	readonly id: string;
	readonly name: string;
	readonly type: typeof attachments.$inferSelect.type;
	readonly size: number;
	/** Who uploaded it; null once that user is gone. */
	readonly createdByUserId: string | null;
}

/** Everything a summary and a confirmation read before a wave is made. */
interface WavePlan {
	readonly occasion: OccasionRecord;
	/** The checked event the template was compiled with, or null. */
	readonly event: WaveEvent | null;
	readonly template: CompiledTemplate;
	readonly mails: readonly PlannedMail[];
	readonly excluded: Readonly<Record<ExclusionReason, number>>;
	/** The excluded contacts by reason as the browser gets them (ruling R10). */
	readonly shownExcluded: Readonly<Record<ShownExclusion, number>>;
	readonly attachments: readonly WaveAttachment[];
	readonly sender: WaveSender;
	readonly problem: WaveProblem | null;
}

/**
 * The character of a stand-in value. Of the characters of a text, `"` costs the most per character
 * in the HTML part (it escapes to the longest HTML entity, `&quot;`, 6 bytes) and the text part
 * (1 byte); the estimate does not undercount a value of its length that way. A non-ASCII value turns
 * the subject into RFC 2047 words, which a stand-in of ASCII does not model: it is an estimate.
 */
const STAND_IN_CHARACTER = '"';
/** The length of every value in the probe mail but the note: a generous bound for names and texts. */
const STAND_IN_VALUE_LENGTH = 100;
/** The length of the random part of a Message-ID (`newMessageId`). */
const MESSAGE_ID_LENGTH = 22;
/** Rows per insert: well below the 65,535 parameters of a PostgreSQL statement. */
const INSERT_CHUNK = 1000;
/** Subject, HTML and text of a mail that does not compile: the probe carries its files only. */
const NO_CONTENT = { html: '', subject: '', text: '' } as const;

/**
 * Checks that a user may send waves of an occasion by hand: `send` in its area, and a manual
 * occasion; the tick makes the waves of a date rule (Design 6.4), and the invoice flow those of an
 * invoice occasion (sub-plan 6).
 *
 * @param actor Who sends.
 * @param occasion The occasion.
 * @throws {ForbiddenError} Without `send` in the area.
 * @throws {OccasionInvalidError} When the occasion has a date rule or is an invoice occasion
 *   (`trigger`).
 */
function assertSendsByHand(actor: Principal, occasion: Readonly<OccasionRecord>): void {
	assertArea(actor, occasion.areaId, 'send');
	if (occasion.trigger !== 'manual') throw new OccasionInvalidError('trigger');
}

/**
 * Loads an occasion the user may send for.
 *
 * @param db The database.
 * @param actor Who sends; needs `send` in the occasion's area.
 * @param occasionId The occasion.
 * @returns The occasion.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the area.
 * @throws {OccasionInvalidError} When the occasion is archived (`archived`) or has a date rule
 *   (`trigger`).
 */
async function sendableOccasion(
	db: Db,
	actor: Principal,
	occasionId: string,
): Promise<OccasionRecord> {
	const occasion = await getOccasion(db, actor, occasionId);
	assertSendsByHand(actor, occasion);
	if (occasion.archivedAt !== null) throw new OccasionInvalidError('archived');
	return occasion;
}

/**
 * Compiles the occasion's template as a wave sends it, for a user who may read it. Runs queries
 * at once: never inside a transaction.
 *
 * @param db The database.
 * @param actor Who sends; reads the template.
 * @param occasion The occasion: its template, trigger and unsubscribe link, and the checked event
 *   of the wave (null for none).
 * @param appOrigin The origin of the app (`APP_URL`).
 * @returns The compiled template, or why it cannot go out.
 */
// oxlint-disable-next-line max-params -- the database, the actor, the occasion and the origin
async function compileFor(
	db: Db,
	actor: Principal,
	occasion: Readonly<
		Pick<OccasionRecord, 'templateId' | 'trigger' | 'unsubscribe'> & { event: WaveEvent | null }
	>,
	appOrigin: string,
): Promise<CompiledTemplate> {
	const template = await getTemplate(db, actor, occasion.templateId);
	const { event, trigger, unsubscribe } = occasion;
	return compileTemplate(db, template, { event, trigger, unsubscribe }, appOrigin);
}

/**
 * The condition for the free files of an occasion among the given ones: of that occasion and held
 * by no wave. `freeAttachments` and the invoice confirmation's check of lost files share it.
 *
 * @param occasionId The occasion.
 * @param ids The attachments to look at.
 * @returns The condition.
 */
function freeFilesOf(occasionId: string, ids: readonly string[]): SQL | undefined {
	return and(
		inArray(attachments.id, [...ids]),
		eq(attachments.occasionId, occasionId),
		isNull(attachments.waveId),
	);
}

/**
 * The files of the flow: each must be an attachment of the occasion that no wave holds.
 *
 * @param db The database or transaction.
 * @param occasionId The occasion.
 * @param ids The attachments the flow chose.
 * @param lock Whether to lock the rows until the transaction ends.
 * @returns The attachments, in the order of `ids`.
 * @throws {WaveAttachmentsGoneError} When one of them is not such an attachment.
 */
// oxlint-disable-next-line max-params -- the database, the occasion, the ids and the lock
async function freeAttachments(
	db: Db,
	occasionId: string,
	ids: readonly string[],
	lock: boolean,
): Promise<WaveAttachment[]> {
	const unique = [...new Set(ids)];
	if (unique.length === 0) return [];
	const query = db
		.select({
			createdByUserId: attachments.createdByUserId,
			id: attachments.id,
			name: attachments.name,
			size: attachments.size,
			type: attachments.type,
		})
		.from(attachments)
		.where(freeFilesOf(occasionId, unique))
		.orderBy(attachments.id);
	const rows = lock ? await query.for('update') : await query;
	const byId = new Map(rows.map((row) => [row.id, row]));
	return unique.map((id) => {
		const row = byId.get(id);
		if (row === undefined) throw new WaveAttachmentsGoneError();
		return row;
	});
}

/**
 * The sender of an occasion with its provider and quota scope.
 *
 * @param db The database.
 * @param senderId The sender; an occasion's sender cannot be deleted.
 * @returns The sender.
 */
async function senderOf(db: Db, senderId: string): Promise<WaveSender> {
	const [row] = await db
		.select({
			connectionId: senders.connectionId,
			displayName: senders.displayName,
			email: senders.email,
			provider: mailConnections.kind,
			replyTo: senders.replyTo,
		})
		.from(senders)
		.innerJoin(mailConnections, eq(mailConnections.id, senders.connectionId))
		.where(eq(senders.id, senderId));
	if (row === undefined) throw new Error('The sender of the occasion does not exist.');
	const { connectionId, provider, ...rest } = row;
	return {
		...rest,
		id: senderId,
		provider,
		scope: provider === 'graph' ? `sender:${senderId}` : `connection:${connectionId}`,
	};
}

/**
 * Reads what a wave needs: the occasion, its compiled template, the recipients and their mails,
 * the attachments and the sender. Never inside a transaction.
 *
 * @param db The database.
 * @param actor Who sends.
 * @param input The occasion, the selection and the attachments; its event checked already.
 * @param appOrigin The origin of the app.
 * @param now The instant.
 * @returns The plan.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 * @throws {OccasionInvalidError} When the occasion is archived or has a date rule.
 * @throws {WaveAttachmentsGoneError} When a chosen file is no free attachment of the occasion.
 */
// oxlint-disable-next-line max-params -- the parameters of `summarizeWave`
async function planWave(
	db: Db,
	actor: Principal,
	input: Readonly<WaveSummaryInput>,
	appOrigin: string,
	now: Date,
): Promise<WavePlan> {
	const occasion = await sendableOccasion(db, actor, input.occasionId);
	const { event } = input;
	const template = await compileFor(db, actor, { ...occasion, event }, appOrigin);
	const recipients = await resolveRecipients(db, actor, occasion, input.selection, now);
	const mails = planMails(occasion.kind, recipients.mailable);
	return {
		attachments: await freeAttachments(db, occasion.id, input.attachmentIds, false),
		event,
		excluded: recipients.excluded,
		mails,
		occasion,
		problem: template.problem ?? (mails.length === 0 ? 'noRecipients' : null),
		sender: await senderOf(db, occasion.senderId),
		shownExcluded: recipients.shownExcluded,
		template,
	};
}

/**
 * The unsubscribe link the probe carries: a stand-in token as long as the longest token a mail of
 * the plan gets (every merged contact of an address is in it), so that the probe is never smaller
 * than a real mail.
 *
 * @param plan The plan.
 * @param appOrigin The origin of the app.
 * @returns The link, or null when the occasion sends none.
 */
function standInLink(plan: WavePlan, appOrigin: string): string | null {
	const { occasion } = plan;
	if (!occasion.unsubscribe) return null;
	const target = { areaId: occasion.areaId, occasionId: occasion.id };
	return standInUnsubscribeLink(appOrigin, target, plan.mails);
}

/**
 * The stand-in of a value in the probe mail.
 *
 * @param key The placeholder key.
 * @param link The stand-in unsubscribe link, or null.
 * @returns The link for the unsubscribe link, else `STAND_IN_VALUE_LENGTH` characters.
 */
function standInOf(key: string, link: string | null): string {
	if (key === UNSUBSCRIBE_URL_KEY) return link ?? '';
	return STAND_IN_CHARACTER.repeat(STAND_IN_VALUE_LENGTH);
}

/** Subject, HTML and text of a probe mail. */
interface ProbeContent {
	readonly subject: string;
	readonly html: string;
	readonly text: string;
}

/**
 * The compiled mail filled with stand-ins (`standInOf`), the unsubscribe link the probe's header
 * carries too.
 *
 * @param mail The compiled mail.
 * @param link The stand-in unsubscribe link, or null.
 * @returns Subject, HTML and text, or none when the stand-ins do not fill it.
 */
function filledWithStandIns(mail: CompiledMail, link: string | null): ProbeContent {
	const values = new Map(mail.slots.map(({ key }) => [key, standInOf(key, link)]));
	const filled = fillMail(mail, values);
	return filled.ok ? filled.mail : NO_CONTENT;
}

/**
 * The compiled mail filled with the given values; a required value they leave out gets its
 * stand-in. An optional slot (the note) never gets one: it stays empty and its section stays out.
 *
 * @param mail The compiled mail.
 * @param values The values per placeholder key.
 * @returns Subject, HTML and text, or none when the mail cannot be filled.
 */
function filledWithValues(mail: CompiledMail, values: ReadonlyMap<string, string>): ProbeContent {
	const filled = fillMail(mail, values);
	if (filled.ok) return filled.mail;
	const completed = new Map(values);
	for (const key of filled.missing) completed.set(key, standInOf(key, null));
	const again = fillMail(mail, completed);
	return again.ok ? again.mail : NO_CONTENT;
}

/**
 * Whether a probe mail with all its attachments exceeds a Graph request (Design 6.4). The probe
 * carries the attachments as zero bytes of their sizes: the request's size depends on the size
 * only. The `.ics` of a wave's event is one of the files, with the length of the real one.
 *
 * @param sender The sender; only a Graph sender has the limit.
 * @param content Subject, HTML and text of the mail.
 * @param files The files of the mail.
 * @param link The unsubscribe link (stand-in token) of the header, or null for none; the content
 *   carries the one of the body.
 * @param now The `Date` header's time.
 * @param to The recipient's address; the sender's own for a manual wave's estimate.
 * @returns True for a Graph sender whose request would be too large.
 */
// oxlint-disable-next-line max-params -- the sender, the content, its files, the link, the clock and the recipient
function contentTooLargeForGraph(
	sender: Readonly<WaveSender>,
	content: ProbeContent,
	files: readonly ProbeFile[],
	link: string | null,
	now: Date,
	to: string = sender.email,
): boolean {
	if (sender.provider !== 'graph') return false;
	const domain = sender.email.slice(sender.email.lastIndexOf('@') + 1);
	const probe = {
		...content,
		attachments: files.map(({ name, size, type }) => ({
			bytes: new Uint8Array(size),
			contentType: type,
			filename: name,
		})),
		bcc: null,
		from: { address: sender.email, name: sender.displayName },
		idempotencyKey: null,
		kind: 'regular' as const,
		listUnsubscribe: link,
		messageId: `<${'x'.repeat(MESSAGE_ID_LENGTH)}@${domain}>`,
		replyTo: sender.replyTo,
		to,
	};
	return graphRequestBytes(probe, now) > GRAPH_REQUEST_LIMIT_BYTES;
}

/**
 * Whether a mail of the compiled template with all its attachments exceeds a Graph request, filled
 * with stand-ins.
 *
 * @param sender The sender; only a Graph sender has the limit.
 * @param mail The compiled mail, or null when it does not compile: the probe then carries its
 *   files only.
 * @param files The files of the mail.
 * @param link The unsubscribe link (stand-in token) in header and body, or null for none.
 * @param now The `Date` header's time.
 * @returns True for a Graph sender whose request would be too large.
 */
// oxlint-disable-next-line max-params -- the sender, the mail, its files, the link and the clock
function mailTooLargeForGraph(
	sender: Readonly<WaveSender>,
	mail: CompiledMail | null,
	files: readonly ProbeFile[],
	link: string | null,
	now: Date,
): boolean {
	const content = mail === null ? NO_CONTENT : filledWithStandIns(mail, link);
	return contentTooLargeForGraph(sender, content, files, link, now);
}

/**
 * Whether a mail of the wave with all its attachments, the `.ics` of its event last, exceeds a
 * Graph request (Design 6.4, 11.3).
 *
 * @param plan The plan.
 * @param appOrigin The origin of the app.
 * @param now The `Date` header's time.
 * @returns True for a Graph sender whose request would be too large.
 */
function graphTooLarge(plan: WavePlan, appOrigin: string, now: Date): boolean {
	const link = standInLink(plan, appOrigin);
	const files = probeFiles(plan.attachments, plan.event, { appOrigin, now });
	return mailTooLargeForGraph(plan.sender, plan.template.mail, files, link, now);
}

/**
 * The priority of a wave's entries: personal mails go first and keep their reserve.
 *
 * @param kind The kind of the occasion.
 * @returns The priority.
 */
function priorityOf(kind: OccasionRecord['kind']): 'group' | 'personal' {
	return kind === 'personal' ? 'personal' : 'group';
}

/**
 * How many club days the wave takes (Design 10.5): from the daily limit, today's count, the
 * reserve of personal mails (only a circular leaves it free) and the entries of the same priority
 * that are due already and go first.
 *
 * @param db The database.
 * @param plan The plan.
 * @param now The instant.
 * @returns The days; 0 without mails.
 */
async function estimateFor(db: Db, plan: WavePlan, now: Date): Promise<number> {
	if (plan.mails.length === 0) return 0;
	const { scope } = plan.sender;
	const priority = priorityOf(plan.occasion.kind);
	const state = await quotaToday(db, scope, now);
	const [ahead] = await db
		.select({ entries: count() })
		.from(outboxEntries)
		.where(
			and(
				inScope(scope),
				eq(outboxEntries.status, 'planned'),
				eq(outboxEntries.priority, priority),
				lte(outboxEntries.notBefore, now),
			),
		);
	return estimateDays({
		limit: state.limit,
		mails: plan.mails.length + (ahead?.entries ?? 0),
		reservedPerDay: priority === 'group' ? state.reserved : 0,
		usedToday: state.used,
	});
}

/**
 * Summarizes the wave a confirmation would make (Design 10.5). An event that does not pass
 * `checkEvent` is the summary's problem `event`, as the confirmation refuses it; `eventMissing`
 * is for a template that needs an event the flow has not got.
 *
 * @param db The database.
 * @param actor Who sends; needs `send` in the occasion's area.
 * @param input The occasion, the selection, the attachments and the event.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @param now The instant.
 * @returns The summary, with the problem that would refuse the wave.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 * @throws {OccasionInvalidError} When the occasion is archived (`archived`) or has a date rule
 *   (`trigger`).
 * @throws {WaveAttachmentsGoneError} When a chosen file is no free attachment of the occasion.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function summarizeWave(
	db: Db,
	actor: Principal,
	input: Readonly<WaveSummaryInput>,
	appOrigin: string,
	now: Date,
): Promise<WaveSummary> {
	const checked = checkedEvent(input.event, now);
	const invalid = checked === 'invalid';
	const plan = await planWave(
		db,
		actor,
		{ ...input, event: invalid ? null : checked },
		appOrigin,
		now,
	);
	return {
		attachmentsBytes: plan.attachments.reduce((sum, { size }) => sum + size, 0),
		estimatedDays: await estimateFor(db, plan, now),
		excluded: { ...plan.shownExcluded },
		graphTooLarge: graphTooLarge(plan, appOrigin, now),
		mails: plan.mails.length,
		merged: plan.mails.filter(({ contacts }) => contacts.length > 1).length,
		problem: invalid ? 'event' : plan.problem,
	};
}

/**
 * Whether a planned start is allowed: not in the past and at most a year ahead (Design 8.7).
 *
 * @param notBefore The start, or null for at once.
 * @param now The instant.
 * @returns True when allowed.
 */
function inSchedule(notBefore: Date | null, now: Date): boolean {
	if (notBefore === null) return true;
	const latest = new Date(now);
	latest.setUTCFullYear(latest.getUTCFullYear() + 1);
	return notBefore.getTime() >= now.getTime() && notBefore.getTime() <= latest.getTime();
}

/**
 * The wave a flow made already, with its number of mails and its start.
 *
 * @param db The database or transaction.
 * @param requestId The key of the flow.
 * @param occasionId The occasion; a key of another occasion's flow finds nothing.
 * @returns The wave, marked as existing, or null.
 */
async function waveOfRequest(
	db: Db,
	requestId: string,
	occasionId: string,
): Promise<FlowWave | null> {
	const [wave] = await db
		.select({ id: waves.id, notBefore: waves.notBefore })
		.from(waves)
		.where(and(eq(waves.requestId, requestId), eq(waves.occasionId, occasionId)));
	if (wave === undefined) return null;
	const [entries] = await db
		.select({ mails: count() })
		.from(outboxEntries)
		.where(eq(outboxEntries.waveId, wave.id));
	return { existing: true, mails: entries?.mails ?? 0, notBefore: wave.notBefore, waveId: wave.id };
}

/**
 * Holds the occasion until the transaction ends, so it can be neither removed nor changed while
 * the wave is made, and checks that it is as the plan read it.
 *
 * @param tx The transaction.
 * @param occasion The occasion as the plan read it.
 * @throws {OccasionNotFoundError} When the occasion is gone.
 * @throws {OccasionInvalidError} When it was archived meanwhile (`archived`).
 * @throws {OccasionChangedError} When somebody changed it since the plan read it.
 */
async function holdOccasion(tx: Db, occasion: OccasionRecord): Promise<void> {
	const [row] = await tx
		.select({ archivedAt: occasions.archivedAt, version: occasions.version })
		.from(occasions)
		.where(eq(occasions.id, occasion.id))
		.for('share');
	if (row === undefined) throw new OccasionNotFoundError();
	if (row.archivedAt !== null) throw new OccasionInvalidError('archived');
	if (row.version !== occasion.version) throw new OccasionChangedError();
}

/**
 * Inserts rows in chunks, one statement each.
 *
 * @param rows The rows.
 * @param insert Inserts one chunk.
 */
async function insertChunked<T>(
	rows: readonly T[],
	insert: (chunk: readonly T[]) => Promise<unknown>,
): Promise<void> {
	for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
		// oxlint-disable-next-line no-await-in-loop -- one statement at a time on the transaction
		await insert(rows.slice(start, start + INSERT_CHUNK));
	}
}

/** What `insertWaveEntries` inserts: the wave's entries, one per mail, and their contacts. */
interface WaveEntriesInput {
	readonly waveId: string;
	readonly senderId: string;
	readonly priority: 'group' | 'personal';
	/** When the mails may go. */
	readonly notBefore: Date;
	readonly mails: readonly PlannedMail[];
	/** The ids of the entries, one per mail in its order; random ones when not given. */
	readonly entryIds?: readonly string[];
}

/**
 * Inserts the entries of a wave, one per mail, and the contacts of each, in chunks: the shared
 * insert of a confirmed wave, of an invoice wave and of the tick's automatic waves (sub-plan 5).
 *
 * @param tx The transaction.
 * @param input The wave, its sender, the priority, when the mails may go, the mails and the ids of
 *   their entries.
 * @returns The entry of each contact, by contact key.
 * @throws {Error} When ids are given, but not one per mail: a caller's mistake, before any insert.
 */
async function insertWaveEntries(
	tx: Db,
	input: Readonly<WaveEntriesInput>,
): Promise<Map<string, string>> {
	const { entryIds, mails, notBefore, priority, senderId, waveId } = input;
	if (entryIds !== undefined && entryIds.length !== mails.length) {
		throw new Error('The entry ids do not match the mails.');
	}
	const entries = mails.map((mail, position) => ({
		id: entryIds?.[position] ?? crypto.randomUUID(),
		mail,
	}));
	await insertChunked(entries, async (chunk) =>
		tx.insert(outboxEntries).values(
			chunk.map(({ id }) => ({
				id,
				notBefore,
				priority,
				senderId,
				source: 'wave' as const,
				sourceId: waveId,
				waveId,
			})),
		),
	);
	const contacts = entries.flatMap(({ id, mail }) =>
		mail.contacts.map((contact, position) => ({
			contactId: contact.id,
			contactKey: contact.contactKey,
			email: mail.address,
			entryId: id,
			kind: contact.kind,
			position,
		})),
	);
	await insertChunked(contacts, async (chunk) => tx.insert(waveContacts).values([...chunk]));
	return new Map(contacts.map(({ contactKey, entryId }) => [contactKey, entryId]));
}

/**
 * Links the chosen files to the wave, after locking them (`for update`). `removeAttachment` and
 * the cleanup delete a file only under the same lock and only while no wave holds it
 * (`deleteFreeAttachment`): this waits for a deletion and then finds the file gone, and a file it
 * linked keeps its object.
 *
 * @param tx The transaction.
 * @param plan The plan.
 * @param waveId The wave.
 * @throws {WaveAttachmentsGoneError} When a file is no free attachment of the occasion any more.
 */
async function linkAttachments(tx: Db, plan: WavePlan, waveId: string): Promise<void> {
	const chosen = plan.attachments.map(({ id }) => id);
	const locked = await freeAttachments(tx, plan.occasion.id, chosen, true);
	if (locked.length === 0) return;
	await tx
		.update(attachments)
		.set({ waveId })
		.where(
			inArray(
				attachments.id,
				locked.map(({ id }) => id),
			),
		);
}

/** The wave row of a confirmed flow, as `insertFlowWave` writes it. */
interface FlowWaveRow {
	/** The occasion as the plan read it; the wave takes its kind and its unsubscribe link. */
	readonly occasion: OccasionRecord;
	/** The template compiled at the confirmation. */
	readonly template: CompiledTemplate;
	readonly senderId: string;
	/** The checked event of the wave; null for none. */
	readonly event: WaveEvent | null;
	/** The key of the flow. */
	readonly requestId: string;
	/** When the mails may go; null: at once. */
	readonly notBefore: Date | null;
}

/**
 * Holds the occasion (`holdOccasion`) and the images of the compiled mail (`holdCompiledImages`)
 * and inserts the wave row of a confirmed flow, unless a confirmation of the same flow made it
 * first: the unique request id makes this one wait for that one to end. The start of the
 * transaction of `confirmWave` and of `confirmInvoices`.
 *
 * @param tx The transaction.
 * @param actor Who confirms.
 * @param row The occasion, the compiled template, the sender, the event, the flow's key and the
 *   start.
 * @returns The id of the new wave, or null when the flow's wave exists.
 * @throws {OccasionNotFoundError} When the occasion is gone.
 * @throws {OccasionInvalidError} When it was archived meanwhile (`archived`).
 * @throws {OccasionChangedError} When somebody changed it since the plan read it.
 * @throws {WaveImageGoneError} When an image of the compiled mail was deleted since.
 */
async function insertFlowWave(
	tx: Db,
	actor: Principal,
	row: Readonly<FlowWaveRow>,
): Promise<string | null> {
	const { occasion, template } = row;
	await holdOccasion(tx, occasion);
	if (template.mail === null) throw new Error('A wave needs a compiled template.');
	await holdCompiledImages(tx, template);
	const [wave] = await tx
		.insert(waves)
		.values({
			areaId: occasion.areaId,
			compiled: template.mail,
			createdByUserId: actor.userId,
			event: row.event,
			kind: occasion.kind,
			notBefore: row.notBefore,
			occasionId: occasion.id,
			requestId: row.requestId,
			salutationTexts: template.salutationTexts,
			senderId: row.senderId,
			templateId: template.templateId,
			templateVersion: template.templateVersion,
			unsubscribe: occasion.unsubscribe,
		})
		.onConflictDoNothing({ target: waves.requestId })
		.returning({ id: waves.id });
	return wave?.id ?? null;
}

/**
 * Logs a wave a flow made (`wave.created`, with its occasion and its number of mails only) and
 * gives it as the confirmation's answer.
 *
 * @param tx The transaction.
 * @param actor Who confirmed.
 * @param wave The wave, its occasion, its number of mails and its start.
 * @returns The wave, not marked as existing.
 */
async function loggedFlowWave(
	tx: Db,
	actor: Principal,
	wave: Readonly<{ waveId: string; occasionId: string; mails: number; notBefore: Date | null }>,
): Promise<FlowWave> {
	const { mails, notBefore, occasionId, waveId } = wave;
	await writeAudit(tx, {
		action: 'wave.created',
		actorUserId: actor.userId,
		details: { mails, occasionId },
		target: `wave:${waveId}`,
	});
	return { existing: false, mails, notBefore, waveId };
}

/**
 * The wave a confirmation of the same flow made while this one waited.
 *
 * @param tx The transaction.
 * @param requestId The key of the flow.
 * @param occasionId The occasion.
 * @returns The wave, its number of mails and its start.
 * @throws {Error} When the key belongs to the wave of another occasion: a forged confirmation.
 */
async function madeWave(tx: Db, requestId: string, occasionId: string): Promise<FlowWave> {
	const made = await waveOfRequest(tx, requestId, occasionId);
	if (made === null) throw new Error('The request id belongs to the wave of another occasion.');
	return made;
}

/**
 * Makes the wave of a plan inside a transaction, unless a confirmation of the same flow made it
 * first: then that wave is the answer.
 *
 * @param tx The transaction.
 * @param actor Who confirms.
 * @param plan The plan.
 * @param input The confirmation.
 * @param now The instant.
 * @returns The wave, its number of mails and its start.
 */
// oxlint-disable-next-line max-params -- the transaction, the actor, the plan, the input and the clock
async function createWave(
	tx: Db,
	actor: Principal,
	plan: WavePlan,
	input: Readonly<WaveConfirmation>,
	now: Date,
): Promise<FlowWave> {
	const { occasion } = plan;
	const waveId = await insertFlowWave(tx, actor, {
		event: plan.event,
		notBefore: input.notBefore,
		occasion,
		requestId: input.requestId,
		senderId: plan.sender.id,
		template: plan.template,
	});
	if (waveId === null) return madeWave(tx, input.requestId, occasion.id);
	await linkAttachments(tx, plan, waveId);
	await insertWaveEntries(tx, {
		mails: plan.mails,
		notBefore: input.notBefore ?? now,
		priority: priorityOf(occasion.kind),
		senderId: plan.sender.id,
		waveId,
	});
	const { notBefore } = input;
	return loggedFlowWave(tx, actor, {
		mails: plan.mails.length,
		notBefore,
		occasionId: occasion.id,
		waveId,
	});
}

/**
 * Plans a confirmed wave; when its files are gone because a confirmation of the same flow ended
 * meanwhile and took them with its wave, that wave is the answer.
 *
 * @param db The database.
 * @param actor Who confirms.
 * @param input The confirmation.
 * @param appOrigin The origin of the app.
 * @param now The instant.
 * @returns The plan, or the flow's wave.
 */
// oxlint-disable-next-line max-params -- the parameters of `confirmWave`
async function planOrMade(
	db: Db,
	actor: Principal,
	input: Readonly<WaveConfirmation>,
	appOrigin: string,
	now: Date,
): Promise<WavePlan | FlowWave> {
	try {
		return await planWave(db, actor, input, appOrigin, now);
	} catch (error) {
		const made =
			error instanceof WaveAttachmentsGoneError
				? await waveOfRequest(db, input.requestId, input.occasionId)
				: null;
		if (made === null) throw error;
		return made;
	}
}

/**
 * The wave an earlier confirmation of a flow made. A retry gets it also after the occasion was
 * archived; without such a wave an archived occasion refuses the confirmation.
 *
 * @param db The database.
 * @param occasion The occasion as read for the confirmation.
 * @param requestId The key of the flow.
 * @returns The wave, or null when the flow made none yet.
 * @throws {OccasionInvalidError} When the occasion is archived and the flow made no wave
 *   (`archived`).
 */
async function earlierFlowWave(
	db: Db,
	occasion: Readonly<Pick<OccasionRecord, 'archivedAt' | 'id'>>,
	requestId: string,
): Promise<FlowWave | null> {
	const made = await waveOfRequest(db, requestId, occasion.id);
	if (made === null && occasion.archivedAt !== null) throw new OccasionInvalidError('archived');
	return made;
}

/**
 * The wave an earlier confirmation of the flow made, for an occasion the user may send for by
 * hand (`earlierFlowWave`).
 *
 * @param db The database.
 * @param actor Who confirms; needs `send` in the occasion's area.
 * @param input The confirmation.
 * @returns The wave, or null when the flow made none yet.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 * @throws {OccasionInvalidError} When the occasion has a date rule (`trigger`), or it is archived
 *   and the flow made no wave (`archived`).
 */
async function earlierWave(
	db: Db,
	actor: Principal,
	input: Readonly<WaveConfirmation>,
): Promise<FlowWave | null> {
	const occasion = await getOccasion(db, actor, input.occasionId);
	assertSendsByHand(actor, occasion);
	return earlierFlowWave(db, occasion, input.requestId);
}

/**
 * Confirms a wave (Design 10.5, 11.1): compiles the template, plans the mails and makes the wave
 * with its entries in one transaction. A start out of range, an event that does not pass
 * `checkEvent`, a problem of the template or the selection, or attachments too large for Graph
 * refuse it before any entry exists. A confirmation of a flow that made its wave already gets that
 * wave (`existing`, with its own start), also when the occasion was archived since.
 *
 * @param db The database.
 * @param actor Who sends; needs `send` in the occasion's area.
 * @param input The occasion, the selection, the attachments, the event, the flow's key and the
 *   start.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @param now The instant.
 * @returns The wave, its number of mails and its start, or why it was refused.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 * @throws {OccasionInvalidError} When the occasion has a date rule (`trigger`), or it is archived
 *   (`archived`) and the flow made no wave.
 * @throws {OccasionChangedError} When the occasion changed while the wave was made.
 * @throws {WaveAttachmentsGoneError} When a chosen file is no free attachment of the occasion.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function confirmWave(
	db: Db,
	actor: Principal,
	input: Readonly<WaveConfirmation>,
	appOrigin: string,
	now: Date,
): Promise<ConfirmedWave> {
	const made = await earlierWave(db, actor, input);
	if (made !== null) return made;
	if (!inSchedule(input.notBefore, now)) return { refused: 'scheduleOutOfRange' };
	const event = checkedEvent(input.event, now);
	if (event === 'invalid') return { refused: 'event' };
	const plan = await planOrMade(db, actor, { ...input, event }, appOrigin, now);
	if ('waveId' in plan) return plan;
	if (plan.problem !== null) return { refused: plan.problem };
	if (graphTooLarge(plan, appOrigin, now)) return { refused: 'graphTooLarge' };
	return db.transaction(async (tx) => createWave(tx, actor, plan, input, now));
}

export { compileTemplate } from './compile-template';
export type { CompiledTemplate } from './compile-template';
export {
	compileFor,
	confirmWave,
	contentTooLargeForGraph,
	earlierFlowWave,
	filledWithValues,
	freeAttachments,
	freeFilesOf,
	inSchedule,
	insertFlowWave,
	insertWaveEntries,
	loggedFlowWave,
	madeWave,
	sendableOccasion,
	senderOf,
	summarizeWave,
	waveOfRequest,
};
export type {
	ConfirmedWave,
	FlowWave,
	ProbeContent,
	WaveAttachment,
	WaveConfirmation,
	WaveEntriesInput,
	WaveProblem,
	WaveRefusal,
	WaveSender,
	WaveSummary,
	WaveSummaryInput,
};
