/*
 * The occasions of the areas (Design 9): a recurring kind of mail („Einladungen“), each event a
 * new wave. Reading needs `read` in the area, creating, changing and removing `edit`; the admin
 * role alone gives neither. The template must belong to the area and the sender be released to
 * it; both are checked under locks that the template and sender functions respect, so a release
 * or a template cannot vanish between the check and the write. An occasion with waves is
 * archived instead of deleted: it cannot be chosen or changed any more, but it keeps its
 * history, its opt-outs and the hold on its template and sender. The activity log names ids and
 * the area.
 *
 * An occasion with a date rule (sub-plan 5, Design 6) is personal, follows a date field of the
 * members that its area sees, and is created switched off. Switching it on or off and changing it
 * while it is on need `send`: the tick then sends its mails like a confirmed wave. Its trigger is
 * chosen when it is created and never changes. An invoice occasion (sub-plan 6) has a document
 * type instead (invoices or credit notes), is personal and carries no unsubscribe link, whatever
 * the form says; neither its document type nor its trigger changes. The template of an occasion
 * must fit its trigger: occasion values only with a date rule (Design 7), invoice values only in
 * an invoice occasion, the unsubscribe link only where the occasion has it.
 */
import { and, count, eq, inArray, isNull, max, sql } from 'drizzle-orm';

import type { AuditAction } from '@/server/audit/audit';
import { writeAudit } from '@/server/audit/audit';
import { todayInClubZone } from '@/server/contacts/calendar';
import { UnknownAreaError } from '@/server/contacts/errors';
import type { FieldKey } from '@/server/contacts/fields';
import { getFieldAreas } from '@/server/contacts/settings';
import { isClockTime } from '@/server/date-rules/clock';
import type { DateField } from '@/server/date-rules/limits';
import type { DateRule, RuleInput } from '@/server/date-rules/rule';
import { checkRule } from '@/server/date-rules/rule';
import type { Db } from '@/server/db/client';
import { isForeignKeyViolationOf, isUniqueViolation } from '@/server/db/errors';
import {
	areas,
	OCCASION_SENDER_FK,
	OCCASION_TEMPLATE_FK,
	occasions,
	outboxEntries,
	senderAreas,
	senders,
	templates,
	waves,
} from '@/server/db/schema';
import type { DocumentType } from '@/server/invoices/limits';
import type { Principal } from '@/server/permissions/principal';
import { assertArea, canAccessArea } from '@/server/permissions/principal';
import { TemplateNotFoundError } from '@/server/templates/errors';
import type { TemplateRecord } from '@/server/templates/templates';
import { loadTemplate } from '@/server/templates/templates';
import { compileTemplate } from '@/server/waves/compile-template';
import { hasControlCharacter } from '@/validation/text';

import {
	OccasionChangedError,
	OccasionInvalidError,
	OccasionNameTakenError,
	OccasionNotFoundError,
} from './errors';
import type { OccasionKind, OccasionTrigger } from './limits';
import { MAX_OCCASION_NAME_LENGTH } from './limits';
// oxlint-disable-next-line import/max-dependencies -- the one rule for typed text is one more import the module needs, not a reason to split it
import { levelToChange } from './rights';

/** What the occasion form sends for a date rule: the rule, the time of day and the group. */
interface DateRuleInput extends RuleInput {
	/** When the mails go on the day, `HH:MM` on the club's clock. */
	readonly sendTime: string;
	/** Only the members of this group; null for every member. */
	readonly group: string | null;
}

/** The date rule of an occasion as it is stored: checked, its values sorted and unique. */
interface OccasionDateRule extends DateRule {
	readonly sendTime: string;
	readonly group: string | null;
}

/** What the occasion form sends. */
interface OccasionInput {
	readonly name: string;
	readonly kind: OccasionKind;
	readonly templateId: string;
	readonly senderId: string;
	readonly unsubscribe: boolean;
	/** The date rule, or null for a manual or an invoice occasion; the trigger follows from it. */
	readonly dateRule: DateRuleInput | null;
	/**
	 * The document type of an invoice occasion; null for the other triggers. Not null means the
	 * trigger `invoice`, a personal occasion without the unsubscribe link, whatever `kind` and
	 * `unsubscribe` say.
	 */
	readonly documentType: DocumentType | null;
}

/** An occasion as the pages read it. */
interface OccasionRecord extends OccasionInput {
	readonly id: string;
	readonly areaId: string;
	readonly trigger: OccasionTrigger;
	readonly dateRule: OccasionDateRule | null;
	/** The club day an occasion with a date rule was switched on; null while it is off. */
	readonly activeSince: string | null;
	/** Set when an occasion with waves was removed; null for a live occasion. */
	readonly archivedAt: Date | null;
	/** How many waves the occasion has. */
	readonly waves: number;
	/** When the latest wave was made; null without waves. */
	readonly lastWaveAt: Date | null;
	/**
	 * How many of its waves still send (planned or running: not stopped, with entries `planned` or
	 * `sending`); archiving the occasion does not stop them.
	 */
	readonly openWaves: number;
	/** Sent back with a change or a removal; a newer one refuses both. */
	readonly version: number;
}

/** How many waves an occasion has, how many of them still send, and when the latest was made. */
interface WaveStats {
	readonly waves: number;
	readonly openWaves: number;
	readonly lastWaveAt: Date | null;
}

/** What decides who may change an occasion and how. */
interface OccasionState {
	readonly areaId: string;
	readonly trigger: OccasionTrigger;
	readonly documentType: DocumentType | null;
	readonly dateField: DateField | null;
	readonly activeSince: string | null;
}

/** The name, the date rule and what follows from the trigger, as they are stored. */
interface CheckedInput {
	readonly name: string;
	readonly dateRule: OccasionDateRule | null;
	readonly trigger: OccasionTrigger;
	readonly documentType: DocumentType | null;
	/** The kind to store: personal for a date rule and an invoice occasion. */
	readonly kind: OccasionKind;
	/** Whether the mails carry the unsubscribe link: never for an invoice occasion. */
	readonly unsubscribe: boolean;
}

/** A stored occasion row, read only. */
type OccasionRow = Readonly<Omit<typeof occasions.$inferSelect, 'ruleValues'>> & {
	readonly ruleValues: readonly number[];
};

/** The columns an occasion row has for its state. */
const stateColumns = {
	activeSince: occasions.activeSince,
	areaId: occasions.areaId,
	dateField: occasions.dateField,
	documentType: occasions.documentType,
	trigger: occasions.trigger,
};

/** A wave that still sends: not stopped, and an entry waits for the outbox or is on its way. */
const waveSends = sql`${waves.stoppedAt} is null and exists (select 1 from ${outboxEntries} where ${outboxEntries.waveId} = ${waves.id} and ${outboxEntries.status} in ('planned', 'sending'))`;

/**
 * The count of waves of an occasion.
 *
 * @param db The database or transaction.
 * @param occasionId The occasion.
 * @returns The number of waves.
 */
async function countWaves(db: Db, occasionId: string): Promise<number> {
	const [row] = await db
		.select({ waves: count() })
		.from(waves)
		.where(eq(waves.occasionId, occasionId));
	return row?.waves ?? 0;
}

/**
 * The waves of occasions: how many, how many still send and when the latest was made, in one
 * query.
 *
 * @param db The database.
 * @param occasionIds The occasions.
 * @returns The numbers per occasion that has waves.
 */
async function waveStats(db: Db, occasionIds: readonly string[]): Promise<Map<string, WaveStats>> {
	if (occasionIds.length === 0) return new Map();
	const rows = await db
		.select({
			lastWaveAt: max(waves.createdAt),
			occasionId: waves.occasionId,
			openWaves: sql<number>`(count(*) filter (where ${waveSends}))::int`,
			waves: count(),
		})
		.from(waves)
		.where(inArray(waves.occasionId, [...occasionIds]))
		.groupBy(waves.occasionId);
	return new Map(
		rows.map(({ lastWaveAt, occasionId, openWaves, waves: made }) => [
			occasionId,
			{ lastWaveAt, openWaves, waves: made },
		]),
	);
}

/**
 * The date rule of a stored row.
 *
 * @param row The row.
 * @returns The rule, or null for a manual occasion.
 */
function dateRuleOf(row: OccasionRow): OccasionDateRule | null {
	if (row.trigger !== 'dateRule' || row.dateField === null || row.sendTime === null) return null;
	return {
		field: row.dateField,
		group: row.groupName,
		sendTime: row.sendTime,
		start: row.ruleStart,
		step: row.ruleStep,
		values: row.ruleValues,
	};
}

/**
 * The stored row as a record.
 *
 * @param row The row.
 * @param stats Its waves; none when absent.
 * @returns The record.
 */
function toRecord(row: OccasionRow, stats: WaveStats | undefined): OccasionRecord {
	return {
		activeSince: row.activeSince,
		archivedAt: row.archivedAt,
		areaId: row.areaId,
		dateRule: dateRuleOf(row),
		documentType: row.documentType,
		id: row.id,
		kind: row.kind,
		lastWaveAt: stats?.lastWaveAt ?? null,
		name: row.name,
		openWaves: stats?.openWaves ?? 0,
		senderId: row.senderId,
		templateId: row.templateId,
		trigger: row.trigger,
		unsubscribe: row.unsubscribe,
		version: row.version,
		waves: stats?.waves ?? 0,
	};
}

/**
 * Lists the occasions of every area the user may read, by name; archived ones come along.
 *
 * @param db The database.
 * @param actor Who asks.
 * @returns The occasions; none without `read` in any area.
 */
async function listOccasions(db: Db, actor: Principal): Promise<OccasionRecord[]> {
	const areaIds = [...actor.areas.keys()].filter((areaId) => canAccessArea(actor, areaId, 'read'));
	if (areaIds.length === 0) return [];
	const rows = await db
		.select()
		.from(occasions)
		.where(inArray(occasions.areaId, areaIds))
		.orderBy(sql`lower(${occasions.name})`, occasions.name, occasions.id);
	const stats = await waveStats(
		db,
		rows.map(({ id }) => id),
	);
	return rows.map((row) => toRecord(row, stats.get(row.id)));
}

/**
 * Loads an occasion for its page.
 *
 * @param db The database.
 * @param actor Who asks; needs `read` in the occasion's area.
 * @param id The occasion.
 * @returns The occasion.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `read` in the area.
 */
async function getOccasion(db: Db, actor: Principal, id: string): Promise<OccasionRecord> {
	const [row] = await db.select().from(occasions).where(eq(occasions.id, id));
	if (row === undefined) throw new OccasionNotFoundError();
	assertArea(actor, row.areaId, 'read');
	const stats = await waveStats(db, [row.id]);
	return toRecord(row, stats.get(row.id));
}

/**
 * The live occasions with a date rule of an area, switched on or off, by name. Without a
 * permission check: for the callers without a user (the Sunday preview) and for those that
 * checked the user's access to the area themselves.
 *
 * @param db The database.
 * @param areaId The area.
 * @param occasionId Only this occasion, when given; none when it belongs to another area.
 * @returns The occasions; archived and manual ones never.
 */
async function liveDateRuleOccasions(
	db: Db,
	areaId: string,
	occasionId?: string,
): Promise<OccasionRecord[]> {
	const rows = await db
		.select()
		.from(occasions)
		.where(
			and(
				eq(occasions.areaId, areaId),
				eq(occasions.trigger, 'dateRule'),
				isNull(occasions.archivedAt),
				occasionId === undefined ? undefined : eq(occasions.id, occasionId),
			),
		)
		.orderBy(sql`lower(${occasions.name})`, occasions.name, occasions.id);
	const stats = await waveStats(
		db,
		rows.map(({ id }) => id),
	);
	return rows.map((row) => toRecord(row, stats.get(row.id)));
}

/**
 * The name in its stored form.
 *
 * @param name What the user typed.
 * @returns The trimmed name.
 * @throws {OccasionInvalidError} When it is empty or too long (`name`).
 */
function checkedName(name: string): string {
	const trimmed = name.trim();
	if (trimmed === '' || trimmed.length > MAX_OCCASION_NAME_LENGTH || hasControlCharacter(trimmed)) {
		throw new OccasionInvalidError('name');
	}
	return trimmed;
}

/** Which areas see each protected member field (`getFieldAreas`). */
type FieldAreas = ReadonlyMap<FieldKey, readonly string[]>;

/**
 * Whether an area sees a date field of the members (Design 6.3): a date rule may only follow such
 * a field. Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param field The date field.
 * @param fieldAreas Which areas see each protected member field (`getFieldAreas`), when the caller
 *   has them already: a caller that asks about many areas and fields reads them once.
 * @returns True when the area sees it.
 */
// oxlint-disable-next-line max-params -- the area, the field and what the caller has read already
async function areaSeesField(
	db: Db,
	areaId: string,
	field: DateField,
	fieldAreas?: FieldAreas,
): Promise<boolean> {
	const areasOf = fieldAreas ?? (await getFieldAreas(db, 'member'));
	return areasOf.get(field)?.includes(areaId) === true;
}

/**
 * The date rule in its stored form.
 *
 * @param input What the form sent.
 * @returns The checked rule, with the group trimmed (empty: none).
 * @throws {OccasionInvalidError} When the rule or the time of day is invalid (`rule`).
 */
function checkedDateRule(input: Readonly<DateRuleInput>): OccasionDateRule {
	const rule = checkRule(input);
	const group = input.group?.trim() ?? '';
	if (rule === null || !isClockTime(input.sendTime) || hasControlCharacter(group)) {
		throw new OccasionInvalidError('rule');
	}
	return { ...rule, group: group === '' ? null : group, sendTime: input.sendTime };
}

/**
 * A template of an area, without a permission check.
 *
 * @param db The database.
 * @param areaId The area.
 * @param templateId The template.
 * @returns The template, or null when it is gone or of another area.
 */
async function templateOfArea(
	db: Db,
	areaId: string,
	templateId: string,
): Promise<TemplateRecord | null> {
	try {
		const template = await loadTemplate(db, templateId);
		return template.areaId === areaId ? template : null;
	} catch (error) {
		if (error instanceof TemplateNotFoundError) return null;
		throw error;
	}
}

/**
 * The trigger a form asks for: a document type makes an invoice occasion, else a date rule a date
 * rule occasion, else a manual one. A form with both is refused by `checkedInput`.
 *
 * @param input The form.
 * @returns The trigger.
 */
function triggerOf(
	input: Readonly<Pick<OccasionInput, 'dateRule' | 'documentType'>>,
): OccasionTrigger {
	if (input.documentType !== null) return 'invoice';
	return input.dateRule === null ? 'manual' : 'dateRule';
}

/**
 * Refuses a template that does not fit the trigger of the occasion: one that uses occasion values
 * without a date rule (Design 7), invoice values outside an invoice occasion, event values outside
 * a manual occasion (a manual occasion takes them: each of its waves brings its event, Design 11),
 * or the unsubscribe link in an invoice occasion (the other triggers meet a missing link at the
 * wave). A template that is gone or of another area is left to `checkChoices`, which refuses it in
 * the transaction; a template that does not compile is no business of this check.
 *
 * @param db The database.
 * @param areaId The area.
 * @param input The templates id and the unsubscribe link as the occasion stores it.
 * @param input.templateId The template.
 * @param input.unsubscribe Whether the mails carry the unsubscribe link.
 * @param trigger The trigger the occasion will have.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @throws {OccasionInvalidError} When the template does not fit (`occasionValues`,
 *   `invoiceValues`, `eventValues`, `unsubscribe`).
 */
// oxlint-disable-next-line max-params -- the database, the area, the choices, the trigger and the origin
async function assertTemplateFits(
	db: Db,
	areaId: string,
	input: Readonly<Pick<OccasionInput, 'templateId' | 'unsubscribe'>>,
	trigger: OccasionTrigger,
	appOrigin: string,
): Promise<void> {
	const template = await templateOfArea(db, areaId, input.templateId);
	if (template === null) return;
	const compiled = await compileTemplate(
		db,
		template,
		// A manual wave brings its event (sub-plan 6b), so only the other triggers refuse its values.
		{ event: null, trigger, unsubscribe: input.unsubscribe },
		appOrigin,
	);
	const { problem } = compiled;
	if (problem === 'occasionValues' || problem === 'invoiceValues' || problem === 'eventValues') {
		throw new OccasionInvalidError(problem);
	}
	// The other triggers meet a link the occasion lacks when a wave is confirmed (sub-plan 4).
	if (problem === 'unsubscribe' && trigger === 'invoice') throw new OccasionInvalidError(problem);
}

/**
 * The date rule of a form that has one: a personal occasion with a valid rule on a field the area
 * sees. Runs queries: never inside a transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param kind The kind the form chose.
 * @param rule The rule the form sent.
 * @returns The rule as it is stored.
 * @throws {OccasionInvalidError} For a circular (`kind`), an invalid rule (`rule`) or a field the
 *   area does not see (`field`).
 */
// oxlint-disable-next-line max-params -- the database, the area, the kind and the rule
async function checkedRule(
	db: Db,
	areaId: string,
	kind: OccasionKind,
	rule: Readonly<DateRuleInput>,
): Promise<OccasionDateRule> {
	if (kind !== 'personal') throw new OccasionInvalidError('kind');
	const dateRule = checkedDateRule(rule);
	if (!(await areaSeesField(db, areaId, dateRule.field))) throw new OccasionInvalidError('field');
	return dateRule;
}

/**
 * Checks the form before its transaction: the name; for a date rule the kind, the rule and that
 * the area sees its field; for an invoice occasion that no date rule comes with it; for any
 * occasion that its template fits the trigger. Runs queries at once: never inside a transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param input The form.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @returns What is stored: the name, the date rule, the trigger, the document type, the kind and
 *   the unsubscribe link.
 * @throws {OccasionInvalidError} For a bad name (`name`), a date rule together with a document
 *   type (`trigger`), a date rule of a circular (`kind`), an invalid rule (`rule`), a field the
 *   area does not see (`field`), or a template that does not fit the trigger (`occasionValues`,
 *   `invoiceValues`, `unsubscribe`).
 */
// oxlint-disable-next-line max-params -- the database, the area, the form and the origin
async function checkedInput(
	db: Db,
	areaId: string,
	input: Readonly<OccasionInput>,
	appOrigin: string,
): Promise<CheckedInput> {
	const name = checkedName(input.name);
	if (input.documentType !== null) {
		if (input.dateRule !== null) throw new OccasionInvalidError('trigger');
		const stored = { kind: 'personal', unsubscribe: false } as const;
		await assertTemplateFits(db, areaId, { ...input, ...stored }, 'invoice', appOrigin);
		return {
			...stored,
			dateRule: null,
			documentType: input.documentType,
			name,
			trigger: 'invoice',
		};
	}
	const dateRule =
		input.dateRule === null ? null : await checkedRule(db, areaId, input.kind, input.dateRule);
	const trigger = dateRule === null ? 'manual' : 'dateRule';
	await assertTemplateFits(db, areaId, input, trigger, appOrigin);
	return {
		dateRule,
		documentType: null,
		kind: input.kind,
		name,
		trigger,
		unsubscribe: input.unsubscribe,
	};
}

/**
 * The columns of the date rule; all empty for a manual occasion.
 *
 * @param rule The checked rule, or null.
 * @returns The columns.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- Drizzle's column types
function ruleColumns(rule: Readonly<OccasionDateRule> | null) {
	return {
		dateField: rule?.field ?? null,
		groupName: rule?.group ?? null,
		ruleStart: rule?.start ?? null,
		ruleStep: rule?.step ?? null,
		ruleValues: rule === null ? [] : [...rule.values],
		sendTime: rule?.sendTime ?? null,
	};
}

/**
 * Checks that the template belongs to the area and the sender is released to it, and holds both
 * until the transaction ends: the sender row is locked in the mode that `updateSender` and
 * `deleteSender` wait for, and the foreign key keeps the template.
 *
 * @param tx The transaction.
 * @param areaId The area.
 * @param input The input.
 * @throws {OccasionInvalidError} When the template is of another area or gone (`templateArea`), or
 *   the sender is not released to the area or gone (`senderNotReleased`).
 */
async function checkChoices(tx: Db, areaId: string, input: Readonly<OccasionInput>): Promise<void> {
	const [template] = await tx
		.select({ areaId: templates.areaId })
		.from(templates)
		.where(eq(templates.id, input.templateId))
		.for('key share');
	if (template?.areaId !== areaId) throw new OccasionInvalidError('templateArea');
	const [sender] = await tx
		.select({ id: senders.id })
		.from(senders)
		.where(eq(senders.id, input.senderId))
		.for('share');
	if (sender === undefined) throw new OccasionInvalidError('senderNotReleased');
	const [release] = await tx
		.select({ senderId: senderAreas.senderId })
		.from(senderAreas)
		.where(and(eq(senderAreas.senderId, input.senderId), eq(senderAreas.areaId, areaId)));
	if (release === undefined) throw new OccasionInvalidError('senderNotReleased');
}

/**
 * Logs a change of an occasion with its id and the area.
 *
 * @param tx The transaction.
 * @param entry The action, who did it, the occasion and its area.
 */
async function logOccasion(
	tx: Db,
	entry: Readonly<{ action: AuditAction; actor: Principal; occasionId: string; areaId: string }>,
): Promise<void> {
	await writeAudit(tx, {
		action: entry.action,
		actorUserId: entry.actor.userId,
		details: { areaId: entry.areaId },
		target: `occasion:${entry.occasionId}`,
	});
}

/**
 * Runs a write that may hit the unique name of the area or a foreign key that a template or
 * sender deleted meanwhile breaks.
 *
 * @param write The write.
 * @returns What the write gives.
 * @throws {OccasionNameTakenError} When another occasion of the area has the name.
 * @throws {OccasionInvalidError} When the template or the sender is gone.
 */
async function withRefusals<T>(write: () => Promise<T>): Promise<T> {
	try {
		return await write();
	} catch (error) {
		if (isUniqueViolation(error)) throw new OccasionNameTakenError();
		if (isForeignKeyViolationOf(error, OCCASION_TEMPLATE_FK))
			throw new OccasionInvalidError('templateArea');
		if (isForeignKeyViolationOf(error, OCCASION_SENDER_FK)) {
			throw new OccasionInvalidError('senderNotReleased');
		}
		throw error;
	}
}

/**
 * Holds an area until the transaction ends, as a foreign key does (`FOR KEY SHARE`).
 *
 * @param tx The transaction.
 * @param areaId The area.
 * @throws {UnknownAreaError} When the area does not exist (any more).
 */
async function holdArea(tx: Db, areaId: string): Promise<void> {
	const [area] = await tx
		.select({ id: areas.id })
		.from(areas)
		.where(eq(areas.id, areaId))
		.for('key share');
	if (area === undefined) throw new UnknownAreaError();
}

/**
 * Creates an occasion: a manual one, one with a date rule, switched off, or an invoice occasion.
 *
 * @param db The database.
 * @param actor Who creates it; needs `edit` in the area.
 * @param areaId The area.
 * @param input The form.
 * @param appOrigin The origin of the app (`APP_URL`), to compile the occasion's template.
 * @returns The id of the occasion.
 * @throws {ForbiddenError} Without `edit` in the area.
 * @throws {UnknownAreaError} When the area does not exist (any more).
 * @throws {OccasionInvalidError} For a bad name, a template of another area, a sender that is not
 *   released to the area, an invalid date rule (`kind`, `rule`, `field`), a date rule together
 *   with a document type (`trigger`) or a template that does not fit the trigger
 *   (`occasionValues`, `invoiceValues`, `unsubscribe`).
 * @throws {OccasionNameTakenError} When another occasion of the area has the name.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function createOccasion(
	db: Db,
	actor: Principal,
	areaId: string,
	input: Readonly<OccasionInput>,
	appOrigin: string,
): Promise<{ id: string }> {
	assertArea(actor, areaId, 'edit');
	const { dateRule, documentType, kind, name, trigger, unsubscribe } = await checkedInput(
		db,
		areaId,
		input,
		appOrigin,
	);
	return withRefusals(async () =>
		db.transaction(async (tx) => {
			await holdArea(tx, areaId);
			await checkChoices(tx, areaId, input);
			const [row] = await tx
				.insert(occasions)
				.values({
					...ruleColumns(dateRule),
					areaId,
					createdByUserId: actor.userId,
					documentType,
					kind,
					name,
					senderId: input.senderId,
					templateId: input.templateId,
					trigger,
					unsubscribe,
					updatedByUserId: actor.userId,
				})
				.returning({ id: occasions.id });
			if (row === undefined) throw new Error('Inserting the occasion returned no row.');
			await logOccasion(tx, { action: 'occasion.created', actor, areaId, occasionId: row.id });
			return { id: row.id };
		}),
	);
}

/**
 * Locks an occasion for a change and compares its version.
 *
 * @param tx The transaction.
 * @param id The occasion.
 * @param version The version the change was based on.
 * @returns The occasion's area, trigger, date field and whether it is switched on.
 * @throws {OccasionNotFoundError} When the occasion is gone.
 * @throws {OccasionChangedError} When somebody changed it since.
 * @throws {OccasionInvalidError} When it is archived (`archived`).
 */
async function lockLive(tx: Db, id: string, version: number): Promise<OccasionState> {
	const [row] = await tx
		.select({ ...stateColumns, archivedAt: occasions.archivedAt, version: occasions.version })
		.from(occasions)
		.where(eq(occasions.id, id))
		.for('update');
	if (row === undefined) throw new OccasionNotFoundError();
	if (row.version !== version) throw new OccasionChangedError();
	if (row.archivedAt !== null) throw new OccasionInvalidError('archived');
	return row;
}

/**
 * The area, trigger, date field and state of an occasion, for the checks before a change.
 *
 * @param db The database.
 * @param id The occasion.
 * @returns The state.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 */
async function stateOf(db: Db, id: string): Promise<OccasionState> {
	const [row] = await db.select(stateColumns).from(occasions).where(eq(occasions.id, id));
	if (row === undefined) throw new OccasionNotFoundError();
	return row;
}

/**
 * Changes an occasion. The row is locked and its version compared, so of two saves based on the
 * same version the second is refused. An archived occasion cannot be changed, and the trigger
 * stays what it was.
 *
 * @param db The database.
 * @param actor Who changes it; needs `edit` in the occasion's area, `send` while it is switched on.
 * @param id The occasion.
 * @param input The form.
 * @param version The version the page loaded.
 * @param appOrigin The origin of the app (`APP_URL`), to compile the occasion's template.
 * @returns The new version.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `edit` in the area, or without `send` while it is switched on.
 * @throws {OccasionChangedError} When somebody saved since the page loaded the occasion.
 * @throws {OccasionInvalidError} For a bad name, a template of another area, a sender that is not
 *   released to the area, an archived occasion, another trigger or document type (`trigger`), an
 *   invalid date rule (`kind`, `rule`, `field`) or a template that does not fit the trigger
 *   (`occasionValues`, `invoiceValues`, `unsubscribe`).
 * @throws {OccasionNameTakenError} When another occasion of the area has the name.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function updateOccasion(
	db: Db,
	actor: Principal,
	id: string,
	input: Readonly<OccasionInput>,
	version: number,
	appOrigin: string,
): Promise<{ version: number }> {
	const before = await stateOf(db, id);
	assertArea(actor, before.areaId, levelToChange(before));
	if (triggerOf(input) !== before.trigger || input.documentType !== before.documentType) {
		throw new OccasionInvalidError('trigger');
	}
	const { dateRule, kind, name, unsubscribe } = await checkedInput(
		db,
		before.areaId,
		input,
		appOrigin,
	);
	return withRefusals(async () =>
		db.transaction(async (tx) => {
			const locked = await lockLive(tx, id, version);
			assertArea(actor, locked.areaId, levelToChange(locked));
			await checkChoices(tx, locked.areaId, input);
			const next = version + 1;
			await tx
				.update(occasions)
				.set({
					...ruleColumns(dateRule),
					kind,
					name,
					senderId: input.senderId,
					templateId: input.templateId,
					unsubscribe,
					updatedAt: new Date(),
					updatedByUserId: actor.userId,
					version: next,
				})
				.where(eq(occasions.id, id));
			const { areaId } = locked;
			await logOccasion(tx, { action: 'occasion.updated', actor, areaId, occasionId: id });
			return { version: next };
		}),
	);
}

/**
 * Switches an occasion with a date rule on or off (Design 6.1, 8.3). Switching on records the
 * club day: the tick catches up only from there. Switching on what is on, or off what is off,
 * changes and logs nothing, but a stale version is still refused.
 *
 * @param db The database.
 * @param actor Who switches it; needs `send` in the occasion's area.
 * @param id The occasion.
 * @param active On or off.
 * @param version The version the page loaded.
 * @param now The instant; its club day is the day it is on since.
 * @returns The version, new when something changed.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the area.
 * @throws {OccasionChangedError} When somebody saved since the page loaded the occasion.
 * @throws {OccasionInvalidError} For a manual occasion (`trigger`), one whose field the area does
 *   not see when it is switched on (`field`), or an archived occasion (`archived`).
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function setOccasionActive(
	db: Db,
	actor: Principal,
	id: string,
	active: boolean,
	version: number,
	now: Date,
): Promise<{ version: number }> {
	const before = await stateOf(db, id);
	assertArea(actor, before.areaId, 'send');
	if (before.dateField === null) throw new OccasionInvalidError('trigger');
	if (active && !(await areaSeesField(db, before.areaId, before.dateField))) {
		throw new OccasionInvalidError('field');
	}
	return db.transaction(async (tx) => {
		const locked = await lockLive(tx, id, version);
		// The field was checked outside the transaction; a change since then is a newer version.
		if (locked.dateField !== before.dateField) throw new OccasionChangedError();
		if ((locked.activeSince !== null) === active) return { version };
		const next = version + 1;
		await tx
			.update(occasions)
			.set({
				activeSince: active ? todayInClubZone(now) : null,
				updatedAt: now,
				updatedByUserId: actor.userId,
				version: next,
			})
			.where(eq(occasions.id, id));
		const action = active ? 'occasion.activated' : 'occasion.deactivated';
		await logOccasion(tx, { action, actor, areaId: locked.areaId, occasionId: id });
		return { version: next };
	});
}

/**
 * Removes an occasion: one without waves is deleted (with its opt-outs), one with waves is
 * archived, so its history and its opt-outs stay; an archived occasion is switched off. Removing
 * a switched-on occasion switches it off, so it needs `send` like switching off (ruling R4).
 *
 * @param db The database.
 * @param actor Who removes it; needs `edit` in the occasion's area, `send` while it is switched on.
 * @param id The occasion.
 * @param version The version the page loaded.
 * @returns What happened to the occasion.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `edit` in the area, or without `send` while it is switched on.
 * @throws {OccasionChangedError} When somebody saved since the page loaded the occasion.
 * @throws {OccasionInvalidError} When the occasion is archived already (`archived`).
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function removeOccasion(
	db: Db,
	actor: Principal,
	id: string,
	version: number,
): Promise<'archived' | 'deleted'> {
	const before = await stateOf(db, id);
	assertArea(actor, before.areaId, levelToChange(before));
	return db.transaction(async (tx) => {
		// The lock waits for a wave being made (`confirmWave` holds the row), so its count is final.
		const locked = await lockLive(tx, id, version);
		assertArea(actor, locked.areaId, levelToChange(locked));
		const { areaId } = locked;
		if ((await countWaves(tx, id)) === 0) {
			await tx.delete(occasions).where(eq(occasions.id, id));
			await logOccasion(tx, { action: 'occasion.deleted', actor, areaId, occasionId: id });
			return 'deleted';
		}
		// An archived occasion is always off (Design 6.1).
		await tx
			.update(occasions)
			.set({
				activeSince: null,
				archivedAt: new Date(),
				updatedAt: new Date(),
				updatedByUserId: actor.userId,
				version: version + 1,
			})
			.where(eq(occasions.id, id));
		await logOccasion(tx, { action: 'occasion.archived', actor, areaId, occasionId: id });
		return 'archived';
	});
}

export {
	areaSeesField,
	createOccasion,
	getOccasion,
	listOccasions,
	liveDateRuleOccasions,
	removeOccasion,
	setOccasionActive,
	updateOccasion,
};
export { defaultUnsubscribe, MAX_OCCASION_NAME_LENGTH } from './limits';
export type { DateRuleInput, FieldAreas, OccasionDateRule, OccasionInput, OccasionRecord };
export type { OccasionKind, OccasionTrigger } from './limits';
