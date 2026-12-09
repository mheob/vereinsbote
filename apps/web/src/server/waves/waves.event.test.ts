import { randomUUID } from 'node:crypto';

import { count, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { emptyTemplate } from '@/mail/starters/starters';
import { insertContact } from '@/server/contacts/testing';
import { auditLog, outboxEntries, waves } from '@/server/db/schema';
import { SAMPLE_EVENT } from '@/server/events/event';
import { APP_ORIGIN } from '@/server/templates/testing';

import type { WaveClub } from './testing';
import { setUpWaveClub } from './testing';
import type { WaveEvent } from './wave-event';
import type { WaveConfirmation } from './waves';
import { confirmWave, summarizeWave } from './waves';

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');
const INVITATION = emptyTemplate({ name: 'Einladung', subject: 'Einladung zu {{event.title}}' });

/**
 * The confirmation of a wave of the club's occasion for every member, sent at once.
 *
 * @param c The club.
 * @param event The event of the wave.
 * @returns The input.
 */
function confirmationOf(c: WaveClub, event: WaveEvent | null): WaveConfirmation {
	return {
		attachmentIds: [],
		event,
		notBefore: null,
		occasionId: c.occasionId,
		requestId: randomUUID(),
		selection: { contactIds: null, filters: {}, kind: 'member', query: '' },
	};
}

/**
 * A club with one member and a template that names the event's title.
 *
 * @returns The club.
 */
async function invitationClub(): Promise<WaveClub> {
	const c = await setUpWaveClub({ template: INVITATION });
	await insertContact(c.db, { email: 'mitglied@example.org', kind: 'member', memberNumber: '1' });
	return c;
}

/**
 * Confirms a wave with an event and reads its row.
 *
 * @param c The club.
 * @param event The event.
 * @returns The stored event and compiled mail.
 * @throws {Error} When the confirmation made no wave.
 */
async function confirmedWave(
	c: WaveClub,
	event: WaveEvent | null,
): Promise<Pick<typeof waves.$inferSelect, 'compiled' | 'event'>> {
	const confirmed = await confirmWave(c.db, c.sender, confirmationOf(c, event), APP_ORIGIN, NOW);
	if (!('waveId' in confirmed)) throw new Error(`The wave was refused: ${confirmed.refused}`);
	const [wave] = await c.db
		.select({ compiled: waves.compiled, event: waves.event })
		.from(waves)
		.where(eq(waves.id, confirmed.waveId));
	if (wave === undefined) throw new Error('The wave has no row.');
	return wave;
}

/**
 * How many rows the wave tables hold.
 *
 * @param c The club.
 * @returns The rows of waves and outbox entries.
 */
async function countsOf(c: WaveClub): Promise<{ waves: number; entries: number }> {
	const [waveRows] = await c.db.select({ n: count() }).from(waves);
	const [entryRows] = await c.db.select({ n: count() }).from(outboxEntries);
	return { entries: entryRows?.n ?? 0, waves: waveRows?.n ?? 0 };
}

describe('the event of a wave', () => {
	it('stores the checked event and puts its values into the compiled template', async () => {
		const c = await invitationClub();
		const typed = { ...SAMPLE_EVENT, location: ' Vereinsheim ', title: '  Sommerfest ' };
		const wave = await confirmedWave(c, typed);

		expect(wave.event).toStrictEqual({ ...SAMPLE_EVENT, location: 'Vereinsheim' });
		expect(wave.compiled.subject).toStrictEqual([
			{ kind: 'text', value: 'Einladung zu Sommerfest' },
		]);
		expect(wave.compiled.slots.map(({ key }) => key)).not.toContain('event.title');
	});

	it('stores no event for a wave without one', async () => {
		const c = await setUpWaveClub();
		await insertContact(c.db, { email: 'mitglied@example.org', kind: 'member', memberNumber: '1' });

		await expect(confirmedWave(c, null)).resolves.toHaveProperty('event', null);
	});

	it('logs no event data', async () => {
		const c = await invitationClub();
		await confirmedWave(c, SAMPLE_EVENT);
		const logged = await c.db.select({ details: auditLog.details }).from(auditLog);

		expect(logged).toContainEqual({ details: { mails: 1, occasionId: c.occasionId } });
		expect(JSON.stringify(logged)).not.toMatch(/Sommerfest|Vereinsheim|2027/u);
	});

	it('names a missing event in the summary and refuses the wave before any entry exists', async () => {
		const c = await invitationClub();
		const input = confirmationOf(c, null);

		await expect(summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toMatchObject({
			mails: 1,
			problem: 'eventMissing',
		});
		await expect(confirmWave(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toStrictEqual({
			refused: 'eventMissing',
		});
		await expect(countsOf(c)).resolves.toStrictEqual({ entries: 0, waves: 0 });
	});

	it('counts a wave with its event without a problem', async () => {
		const c = await invitationClub();
		const input = confirmationOf(c, SAMPLE_EVENT);

		await expect(summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toMatchObject({
			mails: 1,
			problem: null,
		});
	});

	it('names an invalid event as the refusal the confirmation gives, not as a missing one', async () => {
		const c = await invitationClub();
		const input = confirmationOf(c, { ...SAMPLE_EVENT, title: ' ' });

		await expect(summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toMatchObject({
			mails: 1,
			problem: 'event',
		});
		await expect(confirmWave(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toStrictEqual({
			refused: 'event',
		});
	});

	it('names an invalid event also where the template needs none', async () => {
		const c = await setUpWaveClub();
		await insertContact(c.db, { email: 'mitglied@example.org', kind: 'member', memberNumber: '1' });
		const input = confirmationOf(c, { ...SAMPLE_EVENT, end: '2027-06-12T17:00' });

		await expect(summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toMatchObject({
			mails: 1,
			problem: 'event',
		});
	});

	it.each([
		['an empty title', { ...SAMPLE_EVENT, title: '   ' }],
		['a NUL character in the title', { ...SAMPLE_EVENT, title: 'Sommer\u0000fest' }],
		['an end before the start', { ...SAMPLE_EVENT, end: '2027-06-12T17:00' }],
		[
			'a start too far ahead',
			{ ...SAMPLE_EVENT, end: '2029-06-12T23:00', start: '2029-06-12T18:00' },
		],
	])('refuses an event with %s before any entry exists', async (_label, event) => {
		const c = await invitationClub();

		await expect(
			confirmWave(c.db, c.sender, confirmationOf(c, event), APP_ORIGIN, NOW),
		).resolves.toStrictEqual({ refused: 'event' });
		await expect(
			summarizeWave(c.db, c.sender, confirmationOf(c, event), APP_ORIGIN, NOW),
		).resolves.toMatchObject({ problem: 'event' });
		await expect(countsOf(c)).resolves.toStrictEqual({ entries: 0, waves: 0 });
	});
});
