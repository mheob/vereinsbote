import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { emptyTemplate } from '@/mail/starters/starters';
import { storeAttachment } from '@/server/attachments/attachments';
import { pdfBytes } from '@/server/attachments/testing';
import { insertContact } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { outboxEntries, waveContacts, waves } from '@/server/db/schema';
import { SAMPLE_EVENT } from '@/server/events/event';
import { ICS_CONTENT_TYPE, icsOf } from '@/server/events/ics';
import type { ClaimedEntry, PrepareContext } from '@/server/sending/outbox';
import { testEnv } from '@/server/sending/testing';
import type { OutgoingMail } from '@/server/sending/transport';
import { createMemoryStorage } from '@/server/storage/memory';

import { wavePreparer } from './preparer';
import type { WaveClub } from './testing';
import { confirmTestWave, setUpWaveClub } from './testing';

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');
/** The host of `APP_URL` in `testEnv`. */
const HOST = 'bote.example.org';
const INVITATION = emptyTemplate({ name: 'Einladung', subject: 'Einladung zu {{event.title}}' });

/**
 * The outbox entry that holds a contact, as the outbox hands it to the preparer.
 *
 * @param db The database.
 * @param contactId The contact.
 * @returns The entry with a Message-ID of its own.
 */
async function entryOf(db: Db, contactId: string): Promise<ClaimedEntry> {
	const [row] = await db
		.select({
			attempts: outboxEntries.attempts,
			id: outboxEntries.id,
			priority: outboxEntries.priority,
			senderId: outboxEntries.senderId,
			sourceId: outboxEntries.sourceId,
		})
		.from(outboxEntries)
		.innerJoin(waveContacts, eq(waveContacts.entryId, outboxEntries.id))
		.where(eq(waveContacts.contactId, contactId));
	if (row === undefined) throw new Error('No entry holds the contact.');
	return {
		...row,
		firstAttemptAt: null,
		messageId: `<${row.id}@example.org>`,
		senderId: row.senderId ?? '',
		source: 'wave',
	};
}

/**
 * The mail the preparer makes of the entry that holds a contact.
 *
 * @param c The club.
 * @param contactId The contact.
 * @param ctx What differs from the test environment without storage.
 * @returns The mail.
 * @throws {Error} When the preparer made no mail.
 */
async function mailFor(
	c: WaveClub,
	contactId: string,
	ctx: Partial<PrepareContext> = {},
): Promise<OutgoingMail> {
	const prepared = await wavePreparer.prepare(c.db, await entryOf(c.db, contactId), {
		env: testEnv(),
		now: NOW,
		storage: null,
		...ctx,
	});
	if (prepared.kind !== 'send') throw new Error(`No mail: ${JSON.stringify(prepared)}`);
	return prepared.mail;
}

/**
 * When a wave was made.
 *
 * @param c The club.
 * @param waveId The wave.
 * @returns Its `created_at`.
 * @throws {Error} When the wave has no row.
 */
async function createdAtOf(c: WaveClub, waveId: string): Promise<Date> {
	const [wave] = await c.db
		.select({ createdAt: waves.createdAt })
		.from(waves)
		.where(eq(waves.id, waveId));
	if (wave === undefined) throw new Error('The wave has no row.');
	return wave.createdAt;
}

/**
 * A club whose template names the event's title, and a member.
 *
 * @param provider The provider of the sender.
 * @returns The club and the member.
 */
async function invitationClub(
	provider: 'graph' | 'resend' = 'graph',
): Promise<{ c: WaveClub; contactId: string }> {
	const c = await setUpWaveClub({ provider, template: INVITATION });
	const contactId = await insertContact(c.db, {
		email: 'mitglied@example.org',
		kind: 'member',
		memberNumber: '1',
	});
	return { c, contactId };
}

describe('the event of a wave in the preparer', () => {
	it('attaches the .ics of the event last, with the wave as UID and its time as DTSTAMP', async () => {
		const { c, contactId } = await invitationClub('resend');
		const storage = createMemoryStorage();
		const flyer = await storeAttachment(c.db, storage, c.sender, c.occasionId, {
			bytes: pdfBytes(2000),
			name: 'flyer.pdf',
		});
		const waveId = await confirmTestWave(c, NOW, [flyer.id], SAMPLE_EVENT);
		const stamp = await createdAtOf(c, waveId);
		const mail = await mailFor(c, contactId, { storage });
		const [, calendar] = mail.attachments;

		expect(mail.subject).toBe('Einladung zu Sommerfest');
		expect(mail.attachments.map(({ filename }) => filename)).toStrictEqual([
			'flyer.pdf',
			'Sommerfest.ics',
		]);
		expect(calendar?.contentType).toBe(ICS_CONTENT_TYPE);
		expect(new TextDecoder().decode(calendar?.bytes)).toBe(
			icsOf(SAMPLE_EVENT, { host: HOST, stamp, waveId }),
		);
	});

	it('names the wave and the host of APP_URL in the UID', async () => {
		const { c, contactId } = await invitationClub();
		const waveId = await confirmTestWave(c, NOW, [], SAMPLE_EVENT);
		const mail = await mailFor(c, contactId);
		const [calendar] = mail.attachments;

		expect(new TextDecoder().decode(calendar?.bytes)).toContain(`\r\nUID:${waveId}@${HOST}\r\n`);
	});

	it('prepares the same .ics byte for byte for a retry', async () => {
		const { c, contactId } = await invitationClub();
		await confirmTestWave(c, NOW, [], SAMPLE_EVENT);
		const once = await mailFor(c, contactId);

		const later = new Date(NOW.getTime() + 3_600_000);

		// The file depends on the wave's `created_at`, not on the time of the preparation.
		await expect(mailFor(c, contactId, { now: later })).resolves.toStrictEqual(once);
		expect(once.attachments).toHaveLength(1);
	});

	it('attaches no file for an event without .ics', async () => {
		const { c, contactId } = await invitationClub();
		await confirmTestWave(c, NOW, [], { ...SAMPLE_EVENT, ics: false });
		const mail = await mailFor(c, contactId);

		expect(mail.subject).toBe('Einladung zu Sommerfest');
		expect(mail.attachments).toStrictEqual([]);
	});
});
