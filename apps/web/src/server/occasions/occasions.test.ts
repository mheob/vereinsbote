import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { emptyTemplate, starterTemplate } from '@/mail/starters/starters';
import { createArea } from '@/server/areas/areas';
import { UnknownAreaError } from '@/server/contacts/errors';
import { setFieldAreas } from '@/server/contacts/settings';
import { setUpClub, userWith } from '@/server/contacts/testing';
import {
	areas,
	auditLog,
	contactOptOuts,
	occasions,
	outboxEntries,
	waves as waveRows,
} from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { Principal } from '@/server/permissions/principal';
import { ForbiddenError } from '@/server/permissions/principal';
import { SenderAreaInUseError, SenderInUseError } from '@/server/sending/errors';
import type { SenderInput } from '@/server/sending/senders';
import { deleteSender, updateSender } from '@/server/sending/senders';
import { graphConnection, senderOn } from '@/server/sending/testing';
import { TemplateInUseError } from '@/server/templates/errors';
import { deleteTemplate } from '@/server/templates/templates';
import { createTemplate } from '@/server/templates/testing';
import { insertWave } from '@/server/waves/testing';

import {
	OccasionChangedError,
	OccasionInvalidError,
	OccasionNameTakenError,
	OccasionNotFoundError,
} from './errors';
import type { DateRuleInput, OccasionInput } from './occasions';
import {
	defaultUnsubscribe,
	getOccasion,
	listOccasions,
	removeOccasion,
	setOccasionActive,
} from './occasions';
import { createOccasion, updateOccasion } from './testing';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type Db = Awaited<ReturnType<typeof createTestDb>>;

interface Club {
	readonly db: Db;
	readonly admin: Principal;
	/** `edit` in "Mitglieder". */
	readonly editor: Principal;
	readonly membersAreaId: string;
	readonly partnersAreaId: string;
	readonly eventsAreaId: string;
	readonly connectionId: string;
	/** A template of "Mitglieder". */
	readonly templateId: string;
	/** A sender released to "Mitglieder". */
	readonly senderId: string;
}

/**
 * A club with the areas "Mitglieder", "Partner" and "Veranstaltungen", one template and one sender
 * released to "Mitglieder".
 *
 * @returns The club.
 */
async function club(): Promise<Club> {
	const db = await createTestDb();
	const { admin, membersAreaId, partnersAreaId } = await setUpClub(db);
	const { areaId: eventsAreaId } = await createArea(db, admin, 'Veranstaltungen');
	const editor = await userWith(db, { [eventsAreaId]: 'edit', [membersAreaId]: 'edit' });
	const connectionId = await graphConnection(db, admin);
	const senderId = await senderOn(db, admin, connectionId, 'verein@example.org', [membersAreaId]);
	const { id: templateId } = await createTemplate(
		db,
		editor,
		membersAreaId,
		emptyTemplate({ name: 'Einladung', subject: 'Sommerfest' }),
	);
	return {
		admin,
		connectionId,
		db,
		editor,
		eventsAreaId,
		membersAreaId,
		partnersAreaId,
		senderId,
		templateId,
	};
}

const inputFor = (c: Club, overrides: Partial<OccasionInput> = {}): OccasionInput => ({
	dateRule: null,
	documentType: null,
	kind: 'circular',
	name: 'Einladungen',
	senderId: c.senderId,
	templateId: c.templateId,
	unsubscribe: true,
	...overrides,
});

/**
 * The audit entries of an action.
 *
 * @param db The database.
 * @param action The action.
 * @returns Target and details of each.
 */
async function auditOf(
	db: Db,
	action: typeof auditLog.$inferSelect.action,
): Promise<{ target: string | null; details: unknown }[]> {
	return db
		.select({ details: auditLog.details, target: auditLog.target })
		.from(auditLog)
		.where(eq(auditLog.action, action));
}

/**
 * All occasion rows.
 *
 * @param db The database.
 * @returns The rows.
 */
async function occasionsOf(db: Db): Promise<unknown[]> {
	return db.select().from(occasions);
}

/**
 * What a promise is refused with.
 *
 * @param promise The promise.
 * @returns The error, or null when it resolved.
 */
async function refusal(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
		return null;
	} catch (error) {
		return error;
	}
}

/**
 * The problem an occasion function was refused with.
 *
 * @param promise The call.
 * @returns The problem of an `OccasionInvalidError`, else what was thrown (null when it resolved).
 */
async function problemOf(promise: Promise<unknown>): Promise<unknown> {
	const error = await refusal(promise);
	return error instanceof OccasionInvalidError ? error.problem : error;
}

/**
 * Archives an occasion: gives it a wave, then removes it.
 *
 * @param c The club.
 * @param id The occasion.
 * @param version The version the removal is based on.
 * @returns What the removal gave.
 */
async function archive(c: Club, id: string, version = 1): Promise<'archived' | 'deleted'> {
	await insertWave(c.db, id);
	return removeOccasion(c.db, c.editor, id, version);
}

/**
 * A template of "Veranstaltungen" and a sender released only to that area.
 *
 * @param c The club.
 * @returns Their ids.
 */
async function foreign(c: Club): Promise<{ templateId: string; senderId: string }> {
	const { id: templateId } = await createTemplate(
		c.db,
		c.editor,
		c.eventsAreaId,
		emptyTemplate({ name: 'Einladung', subject: 'Fest' }),
	);
	const senderId = await senderOn(c.db, c.admin, c.connectionId, 'andere@example.org', [
		c.eventsAreaId,
	]);
	return { senderId, templateId };
}

const release = (c: Club, areaIds: readonly string[]): SenderInput => ({
	archiveBcc: null,
	areaIds,
	connectionId: c.connectionId,
	dailyLimit: null,
	displayName: 'Verein',
	email: 'verein@example.org',
	perMinute: null,
	replyTo: null,
});

const optOut = (occasionId: string): typeof contactOptOuts.$inferInsert => ({
	contactKey: 'nr:1001',
	kind: 'member',
	occasionId,
	scope: 'occasion',
});

describe('occasion rights', () => {
	it('creates occasions with read, edit and send rights as in design 18', async () => {
		const c = await club();
		const reader = await userWith(c.db, { [c.membersAreaId]: 'read' });
		const sender = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const adminWithoutArea = await userWith(c.db, {}, { isAdmin: true });
		const input = inputFor(c);

		await expect(createOccasion(c.db, reader, c.membersAreaId, input)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(createOccasion(c.db, adminWithoutArea, c.membersAreaId, input)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(createOccasion(c.db, c.editor, c.membersAreaId, input)).resolves.toHaveProperty(
			'id',
		);

		const named = inputFor(c, { name: 'Rundbrief' });

		await expect(createOccasion(c.db, sender, c.membersAreaId, named)).resolves.toHaveProperty(
			'id',
		);
		await expect(occasionsOf(c.db)).resolves.toHaveLength(2);
	});

	it('lets readers see an occasion and nobody without rights change it', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const reader = await userWith(c.db, { [c.membersAreaId]: 'read' });
		const other = await userWith(c.db, { [c.eventsAreaId]: 'read' });

		await expect(getOccasion(c.db, reader, id)).resolves.toStrictEqual({
			activeSince: null,
			archivedAt: null,
			areaId: c.membersAreaId,
			dateRule: null,
			documentType: null,
			id,
			kind: 'circular',
			lastWaveAt: null,
			name: 'Einladungen',
			openWaves: 0,
			senderId: c.senderId,
			templateId: c.templateId,
			trigger: 'manual',
			unsubscribe: true,
			version: 1,
			waves: 0,
		});
		await expect(listOccasions(c.db, reader)).resolves.toHaveLength(1);
		await expect(listOccasions(c.db, other)).resolves.toStrictEqual([]);
		await expect(getOccasion(c.db, other, id)).rejects.toThrow(ForbiddenError);
		await expect(updateOccasion(c.db, reader, id, inputFor(c), 1)).rejects.toThrow(ForbiddenError);
	});

	it('lets readers remove nothing', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const reader = await userWith(c.db, { [c.membersAreaId]: 'read' });

		await expect(removeOccasion(c.db, reader, id, 1)).rejects.toThrow(ForbiddenError);
	});
});

describe('occasion names', () => {
	it('lists the occasions of readable areas by name', async () => {
		const c = await club();
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { name: ' b-Rundbrief ' }));
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { name: 'A-Einladung' }));
		const list = await listOccasions(c.db, c.editor);

		expect(list.map(({ name }) => name)).toStrictEqual(['A-Einladung', 'b-Rundbrief']);
	});

	it('keeps a name unique in its area, ignoring case', async () => {
		const c = await club();
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { name: 'A-Einladung' }));
		const same = inputFor(c, { name: 'a-einladung' });

		await expect(createOccasion(c.db, c.editor, c.membersAreaId, same)).rejects.toThrow(
			OccasionNameTakenError,
		);

		// Another area may use it.
		const { id: eventsTemplate } = await createTemplate(
			c.db,
			c.editor,
			c.eventsAreaId,
			emptyTemplate({ name: 'Einladung', subject: 'Fest' }),
		);
		const eventsSender = await senderOn(c.db, c.admin, c.connectionId, 'fest@example.org', [
			c.eventsAreaId,
		]);
		const events = { ...same, senderId: eventsSender, templateId: eventsTemplate };

		await expect(createOccasion(c.db, c.editor, c.eventsAreaId, events)).resolves.toHaveProperty(
			'id',
		);
	});

	it('refuses an empty or too long name', async () => {
		const c = await club();
		const empty = inputFor(c, { name: '  ' });
		const long = inputFor(c, { name: 'x'.repeat(101) });
		const first = refusal(createOccasion(c.db, c.editor, c.membersAreaId, empty));
		const second = refusal(createOccasion(c.db, c.editor, c.membersAreaId, long));

		await expect(first).resolves.toMatchObject({ problem: 'name' });
		await expect(second).resolves.toBeInstanceOf(OccasionInvalidError);

		const nul = inputFor(c, { name: 'Fest\u0000spiel' });

		await expect(
			refusal(createOccasion(c.db, c.editor, c.membersAreaId, nul)),
		).resolves.toMatchObject({
			problem: 'name',
		});
	});

	it('presets the unsubscribe link by kind', () => {
		expect(defaultUnsubscribe('circular')).toBe(true);
		expect(defaultUnsubscribe('personal')).toBe(false);
	});
});

describe('template and sender of an occasion', () => {
	it('refuses a template of another area', async () => {
		const c = await club();
		const { templateId } = await foreign(c);
		const input = inputFor(c, { templateId });
		const created = refusal(createOccasion(c.db, c.editor, c.membersAreaId, input));

		await expect(created).resolves.toBeInstanceOf(OccasionInvalidError);
		await expect(created).resolves.toMatchObject({ problem: 'templateArea' });

		const gone = inputFor(c, { templateId: UNKNOWN_ID });
		const missing = refusal(createOccasion(c.db, c.editor, c.membersAreaId, gone));

		await expect(missing).resolves.toMatchObject({ problem: 'templateArea' });
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it('refuses a sender not released to the area', async () => {
		const c = await club();
		const { senderId } = await foreign(c);
		const input = inputFor(c, { senderId });
		const created = refusal(createOccasion(c.db, c.editor, c.membersAreaId, input));

		await expect(created).resolves.toBeInstanceOf(OccasionInvalidError);
		await expect(created).resolves.toMatchObject({ problem: 'senderNotReleased' });

		const gone = inputFor(c, { senderId: UNKNOWN_ID });
		const missing = refusal(createOccasion(c.db, c.editor, c.membersAreaId, gone));

		await expect(missing).resolves.toMatchObject({ problem: 'senderNotReleased' });
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it('checks both again when an occasion is changed', async () => {
		const c = await club();
		const { senderId, templateId } = await foreign(c);
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const otherSender = inputFor(c, { senderId });
		const otherTemplate = inputFor(c, { templateId });

		await expect(updateOccasion(c.db, c.editor, id, otherSender, 1)).rejects.toThrow(
			OccasionInvalidError,
		);
		await expect(updateOccasion(c.db, c.editor, id, otherTemplate, 1)).rejects.toThrow(
			OccasionInvalidError,
		);
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({ version: 1 });
	});

	it('blocks deleting a template that an occasion uses', async () => {
		const c = await club();
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { name: 'B-Rundbrief' }));
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { name: 'A-Einladungen' }));
		const error = refusal(deleteTemplate(c.db, c.editor, c.templateId, 1));

		await expect(error).resolves.toBeInstanceOf(TemplateInUseError);
		await expect(error).resolves.toMatchObject({ occasions: ['A-Einladungen', 'B-Rundbrief'] });
	});

	it('blocks deleting a template that an archived occasion uses', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		await archive(c, id);

		await expect(deleteTemplate(c.db, c.editor, c.templateId, 1)).rejects.toThrow(
			TemplateInUseError,
		);
	});

	it('keeps a template of an occasion even when the check is bypassed', async () => {
		const c = await club();
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		// The foreign key is the net under the check: a direct delete is refused by the database.
		const direct = c.db.execute(sql`delete from templates where id = ${c.templateId}`);

		await expect(direct).rejects.toThrow();
	});
});

describe('changing an occasion', () => {
	it('changes an occasion under its version', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const changed = inputFor(c, { kind: 'personal', unsubscribe: false });

		await expect(updateOccasion(c.db, c.editor, id, changed, 1)).resolves.toStrictEqual({
			version: 2,
		});
		await expect(updateOccasion(c.db, c.editor, id, inputFor(c), 1)).rejects.toThrow(
			OccasionChangedError,
		);
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			kind: 'personal',
			unsubscribe: false,
			version: 2,
		});
	});

	it('refuses a name another occasion of the area has', async () => {
		const c = await club();
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const other = await createOccasion(
			c.db,
			c.editor,
			c.membersAreaId,
			inputFor(c, { name: 'Rundbrief' }),
		);
		const taken = inputFor(c, { name: 'EINLADUNGEN' });

		await expect(updateOccasion(c.db, c.editor, other.id, taken, 1)).rejects.toThrow(
			OccasionNameTakenError,
		);
	});

	it('refuses unknown occasions and areas', async () => {
		const c = await club();

		await expect(updateOccasion(c.db, c.editor, UNKNOWN_ID, inputFor(c), 1)).rejects.toThrow(
			OccasionNotFoundError,
		);
		await expect(getOccasion(c.db, c.editor, UNKNOWN_ID)).rejects.toThrow(OccasionNotFoundError);
		await expect(removeOccasion(c.db, c.editor, UNKNOWN_ID, 1)).rejects.toThrow(
			OccasionNotFoundError,
		);
		await expect(createOccasion(c.db, c.editor, UNKNOWN_ID, inputFor(c))).rejects.toThrow(
			ForbiddenError,
		);
	});

	it('refuses an occasion in an area that is gone', async () => {
		const c = await club();
		const { areaId } = await createArea(c.db, c.admin, 'Archiv');
		const archivist = await userWith(c.db, { [areaId]: 'edit' });
		await c.db.delete(areas).where(eq(areas.id, areaId));

		await expect(createOccasion(c.db, archivist, areaId, inputFor(c))).rejects.toThrow(
			UnknownAreaError,
		);
	});

	it('logs ids and the area, never names', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		await updateOccasion(c.db, c.editor, id, inputFor(c, { kind: 'personal' }), 1);
		await removeOccasion(c.db, c.editor, id, 2);
		const entry = [{ details: { areaId: c.membersAreaId }, target: `occasion:${id}` }];

		await expect(auditOf(c.db, 'occasion.created')).resolves.toStrictEqual(entry);
		await expect(auditOf(c.db, 'occasion.updated')).resolves.toStrictEqual(entry);
		await expect(auditOf(c.db, 'occasion.deleted')).resolves.toStrictEqual(entry);
	});
});

describe('removing an occasion', () => {
	it('deletes an occasion without waves', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));

		await expect(removeOccasion(c.db, c.editor, id, 2)).rejects.toThrow(OccasionChangedError);
		await expect(removeOccasion(c.db, c.editor, id, 1)).resolves.toBe('deleted');
		await expect(getOccasion(c.db, c.editor, id)).rejects.toThrow(OccasionNotFoundError);
		await expect(removeOccasion(c.db, c.editor, id, 1)).rejects.toThrow(OccasionNotFoundError);
	});

	it('archives an occasion with waves', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));

		await expect(archive(c, id)).resolves.toBe('archived');

		const archived = await getOccasion(c.db, c.editor, id);

		expect(archived.archivedAt).toBeInstanceOf(Date);
		expect(archived).toMatchObject({ version: 2, waves: 1 });
		await expect(auditOf(c.db, 'occasion.archived')).resolves.toStrictEqual([
			{ details: { areaId: c.membersAreaId }, target: `occasion:${id}` },
		]);
		await expect(listOccasions(c.db, c.editor)).resolves.toHaveLength(1);
	});

	it('counts the waves of an occasion and tells the latest', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const other = await createOccasion(
			c.db,
			c.editor,
			c.membersAreaId,
			inputFor(c, { name: 'Rundbrief' }),
		);
		const latest = new Date('2026-11-20T10:00:00.000Z');
		await insertWave(c.db, id, { createdAt: new Date('2026-10-01T10:00:00.000Z') });
		await insertWave(c.db, id, { createdAt: latest });

		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			lastWaveAt: latest,
			waves: 2,
		});

		const listed = await listOccasions(c.db, c.editor);

		expect(listed.map(({ lastWaveAt, waves }) => ({ lastWaveAt, waves }))).toStrictEqual([
			{ lastWaveAt: latest, waves: 2 },
			{ lastWaveAt: null, waves: 0 },
		]);
		expect(listed.map((occasion) => occasion.id)).toStrictEqual([id, other.id]);
	});

	it('counts the waves that still send: planned or running, not stopped or done', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const other = await createOccasion(
			c.db,
			c.editor,
			c.membersAreaId,
			inputFor(c, { name: 'Rundbrief' }),
		);
		const entriesOf = async (
			statuses: readonly (typeof outboxEntries.$inferInsert)['status'][],
		): Promise<string> => {
			const waveId = await insertWave(c.db, id);
			await c.db.insert(outboxEntries).values(
				statuses.map((status) => ({
					priority: 'group' as const,
					source: 'wave' as const,
					sourceId: waveId,
					status,
					waveId,
				})),
			);
			return waveId;
		};
		await entriesOf(['planned']);
		await entriesOf(['sending', 'sent']);
		// Done: every entry has a final status; an uncertain one waits for a person.
		await entriesOf(['sent', 'failed', 'uncertain']);
		// Stopped: its planned entries were cancelled.
		const stopped = await entriesOf(['cancelled', 'sent']);
		await c.db.update(waveRows).set({ stoppedAt: new Date() }).where(eq(waveRows.id, stopped));
		await insertWave(c.db, other.id);

		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			openWaves: 2,
			waves: 4,
		});

		const listed = await listOccasions(c.db, c.editor);

		expect(listed.map(({ openWaves, waves }) => ({ openWaves, waves }))).toStrictEqual([
			{ openWaves: 2, waves: 4 },
			{ openWaves: 0, waves: 1 },
		]);
	});

	it('cannot change or remove an archived occasion', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		await archive(c, id);
		const refused = refusal(updateOccasion(c.db, c.editor, id, inputFor(c), 2));

		await expect(refused).resolves.toMatchObject({ problem: 'archived' });
		await expect(removeOccasion(c.db, c.editor, id, 2)).rejects.toThrow(OccasionInvalidError);
	});
});

describe('senders and occasions', () => {
	it('blocks removing a sender release that an occasion uses', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const withoutMembers = release(c, [c.eventsAreaId]);
		const refused = refusal(updateSender(c.db, c.admin, c.senderId, withoutMembers, 1));

		await expect(refused).resolves.toBeInstanceOf(SenderAreaInUseError);
		await expect(refused).resolves.toMatchObject({ occasions: [id] });
	});

	it('lets a release go that no occasion uses', async () => {
		const c = await club();
		await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const both = release(c, [c.membersAreaId, c.eventsAreaId]);

		await expect(updateSender(c.db, c.admin, c.senderId, both, 1)).resolves.toStrictEqual({
			version: 2,
		});

		const kept = release(c, [c.membersAreaId]);

		await expect(updateSender(c.db, c.admin, c.senderId, kept, 2)).resolves.toStrictEqual({
			version: 3,
		});
	});

	it('holds the release for an archived occasion too', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		await archive(c, id);

		await expect(updateSender(c.db, c.admin, c.senderId, release(c, []), 1)).rejects.toThrow(
			SenderAreaInUseError,
		);
	});

	it('blocks deleting a sender that an occasion uses', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const refused = refusal(deleteSender(c.db, c.admin, c.senderId));

		await expect(refused).resolves.toBeInstanceOf(SenderInUseError);
		await expect(refused).resolves.toMatchObject({ reason: 'occasions' });

		await removeOccasion(c.db, c.editor, id, 1);

		await expect(deleteSender(c.db, c.admin, c.senderId)).resolves.toBeUndefined();
	});
});

describe('opt-outs of an occasion', () => {
	it('links an occasion opt-out to a real occasion', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		await c.db.insert(contactOptOuts).values(optOut(id));

		// The same contact twice for one occasion is refused, for another occasion it is not.
		await expect(c.db.insert(contactOptOuts).values(optOut(id))).rejects.toThrow();

		const other = await createOccasion(
			c.db,
			c.editor,
			c.membersAreaId,
			inputFor(c, { name: 'Rundbrief' }),
		);

		await expect(c.db.insert(contactOptOuts).values(optOut(other.id))).resolves.toBeDefined();
		// No opt-out can point to an occasion that does not exist.
		await expect(c.db.insert(contactOptOuts).values(optOut(UNKNOWN_ID))).rejects.toThrow();
	});

	it('removes the opt-outs with the occasion', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		await c.db.insert(contactOptOuts).values(optOut(id));
		await removeOccasion(c.db, c.editor, id, 1);

		await expect(c.db.select().from(contactOptOuts)).resolves.toStrictEqual([]);
	});

	it('keeps the opt-outs of an archived occasion', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		await c.db.insert(contactOptOuts).values(optOut(id));
		await archive(c, id);

		await expect(c.db.select().from(contactOptOuts)).resolves.toHaveLength(1);
	});
});

/** 00:30 on 2026-11-27 in Berlin, still 2026-11-26 in UTC. */
const NOW = new Date('2026-11-26T23:30:00.000Z');

const BIRTHDAYS: DateRuleInput = {
	field: 'birthDate',
	group: null,
	sendTime: '08:00',
	start: 30,
	step: 10,
	values: [25, 75],
};

const ruleInputFor = (c: Club, overrides: Partial<OccasionInput> = {}): OccasionInput =>
	inputFor(c, {
		dateRule: BIRTHDAYS,
		kind: 'personal',
		name: 'Geburtstage',
		unsubscribe: false,
		...overrides,
	});

/**
 * A template of "Mitglieder" whose subject holds the years of the occasion.
 *
 * @param c The club.
 * @returns Its id.
 */
async function yearsTemplate(c: Club): Promise<string> {
	const { id } = await createTemplate(
		c.db,
		c.editor,
		c.membersAreaId,
		emptyTemplate({ name: 'Geburtstag', subject: 'Zum {{occasion.years}}. Geburtstag' }),
	);
	return id;
}

/**
 * A switched-on occasion with a date rule in "Mitglieder", and a user with `send` there who
 * switched it on.
 *
 * @param c The club.
 * @returns The occasion, its version and the user.
 */
async function switchedOn(c: Club): Promise<{ id: string; sender: Principal; version: number }> {
	const sender = await userWith(c.db, { [c.membersAreaId]: 'send' });
	const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, ruleInputFor(c));
	const { version } = await setOccasionActive(c.db, sender, id, true, 1, NOW);
	return { id, sender, version };
}

describe('occasions with a date rule', () => {
	it('creates a switched-off personal occasion with the rule', async () => {
		const c = await club();
		const input = ruleInputFor(c, { dateRule: { ...BIRTHDAYS, values: [75, 25, 75] } });
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, input);

		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			activeSince: null,
			dateRule: {
				field: 'birthDate',
				group: null,
				sendTime: '08:00',
				start: 30,
				step: 10,
				values: [25, 75],
			},
			kind: 'personal',
			trigger: 'dateRule',
			unsubscribe: false,
		});
	});

	it('keeps a group and a rule of single values only', async () => {
		const c = await club();
		const rule = { ...BIRTHDAYS, group: ' Fußball ', start: null, step: null, values: [50] };
		const input = ruleInputFor(c, { dateRule: rule });
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, input);
		const occasion = await getOccasion(c.db, c.editor, id);

		expect(occasion.dateRule).toStrictEqual({
			field: 'birthDate',
			group: 'Fußball',
			sendTime: '08:00',
			start: null,
			step: null,
			values: [50],
		});
	});

	it('refuses a date rule for a circular', async () => {
		const c = await club();
		const circular = ruleInputFor(c, { kind: 'circular' });
		const refused = problemOf(createOccasion(c.db, c.editor, c.membersAreaId, circular));

		await expect(refused).resolves.toBe('kind');
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it.each([
		['half a series', { step: null }],
		['a year above 150', { values: [151] }],
		['a field that is no date of the members', { field: 'exitDate' }],
		['a time without its leading zero', { sendTime: '8:00' }],
		['a group with a NUL', { group: 'Fuß\u0000ball' }],
	])('refuses a rule with %s', async (_case, change: Partial<DateRuleInput>) => {
		const c = await club();
		const input = ruleInputFor(c, { dateRule: { ...BIRTHDAYS, ...change } });
		const refused = problemOf(createOccasion(c.db, c.editor, c.membersAreaId, input));

		await expect(refused).resolves.toBe('rule');
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it('refuses a rule on a date field the area does not see', async () => {
		const c = await club();
		// "Veranstaltungen" does not see the members' birth dates.
		const events = ruleInputFor(c, await foreign(c));
		const refused = problemOf(createOccasion(c.db, c.editor, c.eventsAreaId, events));

		await expect(refused).resolves.toBe('field');
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it('refuses occasion values in the template of a manual occasion', async () => {
		const c = await club();
		const templateId = await yearsTemplate(c);
		const manual = refusal(
			createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { templateId })),
		);

		await expect(manual).resolves.toBeInstanceOf(OccasionInvalidError);
		await expect(manual).resolves.toMatchObject({ problem: 'occasionValues' });

		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const changed = refusal(updateOccasion(c.db, c.editor, id, inputFor(c, { templateId }), 1));

		await expect(changed).resolves.toMatchObject({ problem: 'occasionValues' });

		// An occasion with a date rule fills them.
		const rule = ruleInputFor(c, { templateId });

		await expect(createOccasion(c.db, c.editor, c.membersAreaId, rule)).resolves.toHaveProperty(
			'id',
		);
	});

	it('keeps the trigger an occasion was created with', async () => {
		const c = await club();
		const manual = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const toRule = refusal(updateOccasion(c.db, c.editor, manual.id, ruleInputFor(c), 1));

		await expect(toRule).resolves.toMatchObject({ problem: 'trigger' });

		const rule = await createOccasion(c.db, c.editor, c.membersAreaId, ruleInputFor(c));
		const toManual = inputFor(c, { kind: 'personal', name: 'Geburtstage' });
		const refused = refusal(updateOccasion(c.db, c.editor, rule.id, toManual, 1));

		await expect(refused).resolves.toMatchObject({ problem: 'trigger' });
	});

	it('changes a switched-off occasion with edit and a switched-on one only with send', async () => {
		const c = await club();
		const offInput = ruleInputFor(c, { name: 'Ehrungen' });
		const { id: off } = await createOccasion(c.db, c.editor, c.membersAreaId, offInput);
		const later = { ...offInput, dateRule: { ...BIRTHDAYS, sendTime: '09:30' } };

		await expect(updateOccasion(c.db, c.editor, off, later, 1)).resolves.toStrictEqual({
			version: 2,
		});

		const named = ruleInputFor(c, { name: 'Jubiläen' });
		const { id, sender, version } = await switchedOn(c);

		await expect(updateOccasion(c.db, c.editor, id, named, version)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(updateOccasion(c.db, sender, id, named, version)).resolves.toStrictEqual({
			version: version + 1,
		});
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			activeSince: '2026-11-27',
			name: 'Jubiläen',
		});
	});

	it('switches an occasion on with send, from the club day', async () => {
		const c = await club();
		const sender = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, ruleInputFor(c));

		await expect(setOccasionActive(c.db, c.editor, id, true, 1, NOW)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(setOccasionActive(c.db, sender, id, true, 1, NOW)).resolves.toStrictEqual({
			version: 2,
		});
		// The club's day, not the server's.
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			activeSince: '2026-11-27',
		});
		await expect(auditOf(c.db, 'occasion.activated')).resolves.toStrictEqual([
			{ details: { areaId: c.membersAreaId }, target: `occasion:${id}` },
		]);
	});

	it('changes nothing when an occasion is on already, but refuses a stale version', async () => {
		const c = await club();
		const { id, sender, version } = await switchedOn(c);

		await expect(setOccasionActive(c.db, sender, id, true, version - 1, NOW)).rejects.toThrow(
			OccasionChangedError,
		);

		const later = new Date('2026-12-01T10:00:00.000Z');

		await expect(setOccasionActive(c.db, sender, id, true, version, later)).resolves.toStrictEqual({
			version,
		});
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			activeSince: '2026-11-27',
		});
		await expect(auditOf(c.db, 'occasion.activated')).resolves.toHaveLength(1);
	});

	it('switches an occasion off with send', async () => {
		const c = await club();
		const { id, sender, version } = await switchedOn(c);

		await expect(setOccasionActive(c.db, c.editor, id, false, version, NOW)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(setOccasionActive(c.db, sender, id, false, version, NOW)).resolves.toStrictEqual({
			version: version + 1,
		});
		// Off is off: a second switch changes and logs nothing.
		await expect(
			setOccasionActive(c.db, sender, id, false, version + 1, NOW),
		).resolves.toStrictEqual({ version: version + 1 });
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({ activeSince: null });
		await expect(auditOf(c.db, 'occasion.deactivated')).resolves.toStrictEqual([
			{ details: { areaId: c.membersAreaId }, target: `occasion:${id}` },
		]);
	});

	it('switches no manual occasion', async () => {
		const c = await club();
		const sender = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const on = problemOf(setOccasionActive(c.db, sender, id, true, 1, NOW));

		await expect(on).resolves.toBe('trigger');

		const off = problemOf(setOccasionActive(c.db, sender, id, false, 1, NOW));

		await expect(off).resolves.toBe('trigger');
	});

	it('switches no archived occasion', async () => {
		const c = await club();
		const sender = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, ruleInputFor(c));
		await archive(c, id);
		const refused = problemOf(setOccasionActive(c.db, sender, id, true, 2, NOW));

		await expect(refused).resolves.toBe('archived');
	});

	it('switches on no occasion whose date field the area does not see', async () => {
		const c = await club();
		const sender = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, ruleInputFor(c));
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.eventsAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});
		const refused = problemOf(setOccasionActive(c.db, sender, id, true, 1, NOW));

		await expect(refused).resolves.toBe('field');
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({ activeSince: null });
		await expect(auditOf(c.db, 'occasion.activated')).resolves.toStrictEqual([]);
	});

	it('archives a switched-on occasion only with send and switches it off', async () => {
		const c = await club();
		const { id, sender, version } = await switchedOn(c);
		await insertWave(c.db, id);

		await expect(removeOccasion(c.db, c.editor, id, version)).rejects.toThrow(ForbiddenError);
		await expect(removeOccasion(c.db, sender, id, version)).resolves.toBe('archived');
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({ activeSince: null });
	});

	it('deletes a switched-on occasion without waves only with send', async () => {
		const c = await club();
		const { id, sender, version } = await switchedOn(c);

		await expect(removeOccasion(c.db, c.editor, id, version)).rejects.toThrow(ForbiddenError);
		await expect(removeOccasion(c.db, sender, id, version)).resolves.toBe('deleted');
		await expect(getOccasion(c.db, c.editor, id)).rejects.toThrow(OccasionNotFoundError);
	});

	it('lets edit remove a switched-off occasion with a date rule', async () => {
		const c = await club();
		const { id, sender, version } = await switchedOn(c);
		const off = await setOccasionActive(c.db, sender, id, false, version, NOW);
		await insertWave(c.db, id);

		await expect(removeOccasion(c.db, c.editor, id, off.version)).resolves.toBe('archived');

		const { id: never } = await createOccasion(
			c.db,
			c.editor,
			c.membersAreaId,
			ruleInputFor(c, { name: 'Jubiläen' }),
		);

		await expect(removeOccasion(c.db, c.editor, never, 1)).resolves.toBe('deleted');
	});

	it('holds the rule columns to the trigger in the database', async () => {
		const c = await club();
		const row = {
			areaId: c.membersAreaId,
			kind: 'personal' as const,
			name: 'Direkt',
			senderId: c.senderId,
			templateId: c.templateId,
			unsubscribe: false,
		};

		await expect(
			c.db.insert(occasions).values({ ...row, dateField: 'birthDate' }),
		).rejects.toThrow();

		const rule = {
			...row,
			dateField: 'birthDate' as const,
			ruleStart: 30,
			ruleStep: 10,
			trigger: 'dateRule' as const,
		};

		await expect(c.db.insert(occasions).values(rule)).rejects.toThrow();
		await expect(
			c.db.insert(occasions).values({ ...rule, kind: 'circular', sendTime: '08:00' }),
		).rejects.toThrow();
		await expect(
			c.db.insert(occasions).values({ ...rule, ruleStep: null, sendTime: '08:00' }),
		).rejects.toThrow();
		await expect(
			c.db.insert(occasions).values({ ...rule, sendTime: '08:00' }),
		).resolves.toBeDefined();
	});
});

/**
 * A template of "Mitglieder" with a subject.
 *
 * @param c The club.
 * @param subject The subject.
 * @returns Its id.
 */
async function templateWithSubject(c: Club, subject: string): Promise<string> {
	const { id } = await createTemplate(
		c.db,
		c.editor,
		c.membersAreaId,
		emptyTemplate({ name: `Vorlage ${subject}`, subject }),
	);
	return id;
}

const invoiceInputFor = (c: Club, overrides: Partial<OccasionInput> = {}): OccasionInput =>
	inputFor(c, { documentType: 'invoice', name: 'Rechnungen', unsubscribe: false, ...overrides });

describe('occasions with the invoice trigger', () => {
	it.each(['invoice', 'creditNote'] as const)(
		'stores a %s occasion as personal and without the unsubscribe link',
		async (documentType) => {
			const c = await club();
			const input = invoiceInputFor(c, { documentType, kind: 'circular', unsubscribe: true });
			const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, input);

			await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
				dateRule: null,
				documentType,
				kind: 'personal',
				trigger: 'invoice',
				unsubscribe: false,
			});
		},
	);

	it('keeps no document type on manual and date rule occasions', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));

		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			documentType: null,
			trigger: 'manual',
		});
	});

	it('refuses a date rule and a document type together', async () => {
		const c = await club();
		const input = invoiceInputFor(c, { dateRule: BIRTHDAYS });
		const refused = problemOf(createOccasion(c.db, c.editor, c.membersAreaId, input));

		await expect(refused).resolves.toBe('trigger');
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it('refuses another document type, and a change from or to an invoice occasion', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c));
		const other = problemOf(
			updateOccasion(c.db, c.editor, id, invoiceInputFor(c, { documentType: 'creditNote' }), 1),
		);
		const toManual = problemOf(updateOccasion(c.db, c.editor, id, inputFor(c), 1));

		await expect(other).resolves.toBe('trigger');
		await expect(toManual).resolves.toBe('trigger');

		const manual = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const toInvoice = problemOf(
			updateOccasion(c.db, c.editor, manual.id, invoiceInputFor(c, { name: 'Einladungen' }), 1),
		);

		await expect(toInvoice).resolves.toBe('trigger');
	});

	it('saves a change of the name and keeps the stored values', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c));
		const input = invoiceInputFor(c, {
			kind: 'circular',
			name: 'Rechnungen 2027',
			unsubscribe: true,
		});

		await expect(updateOccasion(c.db, c.editor, id, input, 1)).resolves.toStrictEqual({
			version: 2,
		});
		await expect(getOccasion(c.db, c.editor, id)).resolves.toMatchObject({
			kind: 'personal',
			name: 'Rechnungen 2027',
			unsubscribe: false,
		});
	});

	it('needs edit to create and read to view; the admin role alone gives nothing', async () => {
		const c = await club();
		const reader = await userWith(c.db, { [c.membersAreaId]: 'read' });
		const adminWithoutArea = await userWith(c.db, {}, { isAdmin: true });

		await expect(createOccasion(c.db, reader, c.membersAreaId, invoiceInputFor(c))).rejects.toThrow(
			ForbiddenError,
		);
		await expect(
			createOccasion(c.db, adminWithoutArea, c.membersAreaId, invoiceInputFor(c)),
		).rejects.toThrow(ForbiddenError);

		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c));

		await expect(getOccasion(c.db, reader, id)).resolves.toMatchObject({ trigger: 'invoice' });
		await expect(getOccasion(c.db, adminWithoutArea, id)).rejects.toThrow(ForbiddenError);
	});

	it('is refused by the database unless the columns fit the trigger', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c));
		const manual = await createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c));
		const noType = c.db.update(occasions).set({ documentType: null }).where(eq(occasions.id, id));
		const manualWithType = c.db
			.update(occasions)
			.set({ documentType: 'invoice' })
			.where(eq(occasions.id, manual.id));
		const circularInvoice = c.db
			.update(occasions)
			.set({ kind: 'circular' })
			.where(eq(occasions.id, id));
		const withLink = c.db.update(occasions).set({ unsubscribe: true }).where(eq(occasions.id, id));
		const withRule = c.db
			.update(occasions)
			.set({ dateField: 'birthDate', ruleValues: [18], sendTime: '08:00' })
			.where(eq(occasions.id, id));

		await expect(noType).rejects.toThrow();
		await expect(manualWithType).rejects.toThrow();
		await expect(circularInvoice).rejects.toThrow();
		await expect(withLink).rejects.toThrow();
		await expect(withRule).rejects.toThrow();
	});

	it('refuses a template with invoice values for a manual occasion', async () => {
		const c = await club();
		const templateId = await templateWithSubject(c, 'Rechnung {{invoice.number}}');
		const refused = problemOf(
			createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { templateId })),
		);

		await expect(refused).resolves.toBe('invoiceValues');
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it('refuses a template with occasion values or the unsubscribe link for an invoice occasion', async () => {
		const c = await club();
		const years = await templateWithSubject(c, 'Zum {{occasion.years}}.');
		const link = await templateWithSubject(c, '{{unsubscribe.url}}');
		const withYears = problemOf(
			createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c, { templateId: years })),
		);
		const withLink = problemOf(
			createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c, { templateId: link })),
		);

		await expect(withYears).resolves.toBe('occasionValues');
		await expect(withLink).resolves.toBe('unsubscribe');
	});

	it('refuses a later save of a template that no longer fits the occasion', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c));
		const templateId = await templateWithSubject(c, 'Zum {{occasion.years}}.');
		const refused = problemOf(
			updateOccasion(c.db, c.editor, id, invoiceInputFor(c, { templateId }), 1),
		);

		await expect(refused).resolves.toBe('occasionValues');
	});

	it('saves the starters Rechnung and Gutschrift for an invoice occasion', async () => {
		const c = await club();
		const ids = await Promise.all(
			(['invoice', 'creditNote'] as const).map(async (starter) => {
				const { defaultName, defaultSubject, ...rest } = starterTemplate(starter);
				const { id } = await createTemplate(c.db, c.editor, c.membersAreaId, {
					...rest,
					name: defaultName,
					subject: defaultSubject,
				});
				return id;
			}),
		);
		const [invoice, creditNote] = ids;

		await expect(
			createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c, { templateId: invoice })),
		).resolves.toHaveProperty('id');
		await expect(
			createOccasion(
				c.db,
				c.editor,
				c.membersAreaId,
				invoiceInputFor(c, {
					documentType: 'creditNote',
					name: 'Gutschriften',
					templateId: creditNote,
				}),
			),
		).resolves.toHaveProperty('id');
	});
});

describe('templates with event values', () => {
	it('refuses them for an occasion with a date rule or an invoice occasion', async () => {
		const c = await club();
		const templateId = await templateWithSubject(c, 'Einladung zu {{event.title}}');
		const rule = problemOf(
			createOccasion(c.db, c.editor, c.membersAreaId, ruleInputFor(c, { templateId })),
		);
		const invoice = problemOf(
			createOccasion(c.db, c.editor, c.membersAreaId, invoiceInputFor(c, { templateId })),
		);

		await expect(rule).resolves.toBe('eventValues');
		await expect(invoice).resolves.toBe('eventValues');
		await expect(occasionsOf(c.db)).resolves.toHaveLength(0);
	});

	it('refuses a later change of an occasion with a date rule to such a template', async () => {
		const c = await club();
		const { id } = await createOccasion(c.db, c.editor, c.membersAreaId, ruleInputFor(c));
		const templateId = await templateWithSubject(c, 'Einladung zu {{event.title}}');
		const refused = problemOf(
			updateOccasion(c.db, c.editor, id, ruleInputFor(c, { templateId }), 1),
		);

		await expect(refused).resolves.toBe('eventValues');
	});

	it('saves them for a manual occasion, which gets the event with each wave', async () => {
		const c = await club();
		const templateId = await templateWithSubject(c, 'Einladung zu {{event.title}}');

		await expect(
			createOccasion(c.db, c.editor, c.membersAreaId, inputFor(c, { templateId })),
		).resolves.toHaveProperty('id');
	});
});
