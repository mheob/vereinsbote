import { describe, expect, it } from 'vite-plus/test';

import { setFieldAreas } from '@/server/contacts/settings';
import { userWith } from '@/server/contacts/testing';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from '@/server/date-rules/testing';
import { outboxEntries, waveContacts } from '@/server/db/schema';
import { insertOccasion } from '@/server/occasions/testing';
import { ForbiddenError } from '@/server/permissions/principal';

import { WaveNotFoundError } from './errors';
import { listEntries, listWaves, loadWave, recentWaves, wavePage } from './overview';
import { insertWave } from './testing';

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');

/** The club of the date rule fixtures. */
type DateRuleClub = Awaited<ReturnType<typeof setUpDateRuleClub>>;

/** The day of the automatic wave's occasion: the day and month of Anna's birth date. */
const BIRTHDAY = '2026-03-14';

/**
 * A club with an automatic wave of its birthday occasion (one sent entry for Anna) and a manual
 * wave of another occasion, both in "Mitglieder".
 *
 * @returns The club, the waves, the occasion of the manual one and the entry of the automatic one.
 */
async function setUpAutomatic(): Promise<{
	c: DateRuleClub;
	automaticId: string;
	manualId: string;
	manualOccasionId: string;
}> {
	const c = await setUpDateRuleClub();
	const annaId = await insertMember(c.db, '1', { birthDate: '1986-03-14', firstName: 'Anna' });
	const automaticId = await insertWave(c.db, c.occasion.id, { occasionDay: BIRTHDAY });
	const [entry] = await c.db
		.insert(outboxEntries)
		.values({
			priority: 'personal',
			recipient: 'mitglied-1@example.org',
			senderId: c.occasion.senderId,
			source: 'wave',
			sourceId: automaticId,
			status: 'sent',
			waveId: automaticId,
		})
		.returning({ id: outboxEntries.id });
	await c.db.insert(waveContacts).values({
		contactId: annaId,
		contactKey: 'nr:1',
		email: 'mitglied-1@example.org',
		entryId: entry?.id ?? '',
		kind: 'member',
		position: 0,
	});
	const manualOccasionId = await insertOccasion(c.db, c.admin, c.membersAreaId, 'Rundschreiben');
	return { automaticId, c, manualId: await insertWave(c.db, manualOccasionId), manualOccasionId };
}

/**
 * Lets only "Finanzen" see the birth date.
 *
 * @param c The club.
 */
async function hideBirthDate(c: DateRuleClub): Promise<void> {
	await setFieldAreas(c.db, c.admin, {
		areaIds: [c.partnersAreaId],
		fieldKey: 'birthDate',
		kind: 'member',
	});
}

describe('automatic waves of a field the area no longer sees', () => {
	it('lists them while the area sees the field of the rule', async () => {
		const { automaticId, c, manualId } = await setUpAutomatic();
		const { items, total } = await listWaves(c.db, c.reader, c.membersAreaId, 1, NOW);

		expect(new Set(items.map(({ id }) => id))).toStrictEqual(new Set([automaticId, manualId]));
		expect(total).toBe(2);
		await expect(listEntries(c.db, c.reader, automaticId, 1)).resolves.toMatchObject({
			items: [{ recipientName: 'Anna' }],
		});
	});

	it('leaves them out of the lists and keeps the manual wave', async () => {
		const { c, manualId, manualOccasionId } = await setUpAutomatic();
		await hideBirthDate(c);
		const listed = await listWaves(c.db, c.reader, c.membersAreaId, 1, NOW);
		const ofBirthdays = { areaId: c.membersAreaId, id: c.occasion.id };
		const ofManual = { areaId: c.membersAreaId, id: manualOccasionId };

		expect(listed.items.map(({ id }) => id)).toStrictEqual([manualId]);
		expect(listed.total).toBe(1);
		await expect(recentWaves(c.db, c.reader, ofBirthdays, NOW)).resolves.toStrictEqual([]);
		await expect(recentWaves(c.db, c.reader, ofManual, NOW)).resolves.toHaveLength(1);
		await expect(wavePage(c.db, c.reader, manualId, 1, NOW)).resolves.toMatchObject({
			wave: { id: manualId },
		});
	});

	it('answers for their page and their entries as for a wave that does not exist', async () => {
		const { automaticId, c } = await setUpAutomatic();
		await hideBirthDate(c);

		await expect(loadWave(c.db, c.reader, automaticId, NOW)).rejects.toBeInstanceOf(
			WaveNotFoundError,
		);
		await expect(listEntries(c.db, c.reader, automaticId, 1)).rejects.toBeInstanceOf(
			WaveNotFoundError,
		);
		await expect(wavePage(c.db, c.reader, automaticId, 1, NOW)).rejects.toBeInstanceOf(
			WaveNotFoundError,
		);
	});

	it('keeps the automatic waves of an occasion on a field the area still sees', async () => {
		const { c } = await setUpAutomatic();
		const entries = await dateRuleOccasion(c, 'Eintritte', {
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		const entryWave = await insertWave(c.db, entries.id, { occasionDay: BIRTHDAY });
		await hideBirthDate(c);
		const { items } = await listWaves(c.db, c.reader, c.membersAreaId, 1, NOW);

		expect(items.map(({ id }) => id)).toContain(entryWave);
		await expect(loadWave(c.db, c.reader, entryWave, NOW)).resolves.toMatchObject({
			id: entryWave,
		});
	});

	it('still refuses a user without read before it says the wave is missing', async () => {
		const { automaticId, c } = await setUpAutomatic();
		await hideBirthDate(c);
		const outsider = await userWith(c.db, { [c.partnersAreaId]: 'read' });

		await expect(loadWave(c.db, outsider, automaticId, NOW)).rejects.toBeInstanceOf(ForbiddenError);
		await expect(listEntries(c.db, outsider, automaticId, 1)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});
});
