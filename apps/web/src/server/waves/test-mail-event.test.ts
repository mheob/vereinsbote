import { count, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import { emptyTemplate } from '@/mail/starters/starters';
import { insertContact, userWith } from '@/server/contacts/testing';
import { setUpDateRuleClub } from '@/server/date-rules/testing';
import { testMailClaims } from '@/server/db/schema';
import { SAMPLE_EVENT } from '@/server/events/event';
import { ICS_CONTENT_TYPE } from '@/server/events/ics';
import type { FakeCall } from '@/server/sending/testing';
import { fakeProviders, testEnv } from '@/server/sending/testing';
import { createMemoryStorage } from '@/server/storage/memory';

import { sendTestMail } from './test-mail';
import type { WaveClub } from './testing';
import { setUpWaveClub } from './testing';
import type { WaveEvent } from './wave-event';

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');
const INVITATION = emptyTemplate({ name: 'Einladung', subject: 'Einladung zu {{event.title}}' });

/** An attachment of the JSON Resend took. */
const resendAttachment = z.object({
	content: z.string(),
	content_type: z.string(),
	filename: z.string(),
});
/** The JSON Resend took, as far as these tests read it. */
const resendPayload = z.object({ attachments: z.array(resendAttachment), subject: z.string() });

/** A Resend club whose template names the event's title, and a member. */
interface InvitationClub {
	readonly c: WaveClub;
	readonly contactId: string;
}

/**
 * A Resend club whose template names the event's title, and a member.
 *
 * @returns The club and the member.
 */
async function invitationClub(): Promise<InvitationClub> {
	const c = await setUpWaveClub({ provider: 'resend', template: INVITATION });
	const contactId = await insertContact(c.db, { email: 'a@example.org', kind: 'member' });
	return { c, contactId };
}

/**
 * A test mail of the club's occasion for the member, at `NOW`.
 *
 * @param club The club and the member.
 * @param fetch The fake providers' `fetch`.
 * @param event The event of the flow, if any.
 * @returns What `sendTestMail` gave.
 */
async function testMail(
	club: InvitationClub,
	fetch: typeof globalThis.fetch,
	event?: WaveEvent,
): ReturnType<typeof sendTestMail> {
	const { c, contactId } = club;
	return sendTestMail(
		{ db: c.db, env: testEnv(), fetch, now: () => NOW, storage: createMemoryStorage() },
		c.sender,
		{ attachmentIds: [], contactId, occasionId: c.occasionId, ...(event && { event }) },
	);
}

/**
 * The mails the fake providers took.
 *
 * @param calls The requests the fake saw.
 * @returns The send requests.
 */
function sends(calls: readonly FakeCall[]): FakeCall[] {
	return calls.filter(({ url }) => url.endsWith('/emails') || url.endsWith('/sendMail'));
}

/**
 * The only mail Resend took, as far as these tests read it.
 *
 * @param calls The requests the fake saw.
 * @returns Its subject and attachments.
 * @throws {Error} When not exactly one mail was sent.
 */
function onlyPayload(calls: readonly FakeCall[]): z.infer<typeof resendPayload> {
	const [sent, ...more] = sends(calls);
	if (sent === undefined || more.length > 0) throw new Error('Not exactly one mail was sent.');
	return resendPayload.parse(JSON.parse(sent.body));
}

/**
 * The text of the last attachment of the only mail Resend took.
 *
 * @param calls The requests the fake saw.
 * @returns The decoded content.
 */
function lastAttachmentText(calls: readonly FakeCall[]): string {
	const content = onlyPayload(calls).attachments.at(-1)?.content ?? '';
	return Buffer.from(content, 'base64').toString('utf8');
}

/**
 * The test mail claims of a user.
 *
 * @param club The club.
 * @returns How many the club's sending user holds.
 */
async function claimsOf(club: InvitationClub): Promise<number> {
	const { c } = club;
	const [row] = await c.db
		.select({ n: count() })
		.from(testMailClaims)
		.where(eq(testMailClaims.userId, c.sender.userId));
	return row?.n ?? 0;
}

describe('the test mail of a flow with an event', () => {
	it('shows the trimmed event and carries its .ics last', async () => {
		const club = await invitationClub();
		const fake = fakeProviders();
		const event = { ...SAMPLE_EVENT, title: ' Sommerfest ' };

		await expect(testMail(club, fake.fetch, event)).resolves.toStrictEqual({ ok: true });

		const payload = onlyPayload(fake.calls);

		expect(payload.subject).toBe('[Test] Einladung zu Sommerfest');
		expect(payload.attachments.at(-1)).toMatchObject({
			content_type: ICS_CONTENT_TYPE,
			filename: 'Sommerfest.ics',
		});
	});

	it('gives the .ics a UID of its own and the time of the mail', async () => {
		const club = await invitationClub();
		const fake = fakeProviders();
		await testMail(club, fake.fetch, SAMPLE_EVENT);
		const text = lastAttachmentText(fake.calls);

		expect(text).toMatch(/\r\nUID:[\da-f-]{36}@bote\.example\.org\r\n/u);
		expect(text).toContain('\r\nDTSTAMP:20261126T090000Z\r\n');
		expect(text).toContain('\r\nSUMMARY:Sommerfest\r\n');
	});

	it('carries no .ics for an event without one', async () => {
		const club = await invitationClub();
		const fake = fakeProviders();
		const event = { ...SAMPLE_EVENT, ics: false };

		await expect(testMail(club, fake.fetch, event)).resolves.toStrictEqual({ ok: true });
		expect(onlyPayload(fake.calls).attachments).toStrictEqual([]);
	});

	it('refuses a template that needs an event when none is given', async () => {
		const club = await invitationClub();
		const fake = fakeProviders();

		await expect(testMail(club, fake.fetch)).resolves.toStrictEqual({ refused: 'eventMissing' });
		expect(sends(fake.calls)).toHaveLength(0);
		await expect(claimsOf(club)).resolves.toBe(0);
	});

	it('refuses an invalid event before it claims a mail of the hour', async () => {
		const club = await invitationClub();
		const fake = fakeProviders();
		const event = { ...SAMPLE_EVENT, end: '2027-06-12T17:00' };

		await expect(testMail(club, fake.fetch, event)).resolves.toStrictEqual({ refused: 'event' });
		expect(sends(fake.calls)).toHaveLength(0);
		await expect(claimsOf(club)).resolves.toBe(0);
	});

	it('takes no event for an occasion with a date rule', async () => {
		const c = await setUpDateRuleClub();
		const tester = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const contactId = await insertContact(c.db, { birthDate: '1986-03-12', kind: 'member' });
		const fake = fakeProviders();
		const refused = sendTestMail(
			{ db: c.db, env: testEnv(), fetch: fake.fetch, now: () => NOW, storage: null },
			tester,
			{ attachmentIds: [], contactId, event: SAMPLE_EVENT, occasionId: c.occasion.id },
		);

		await expect(refused).rejects.toMatchObject({ problem: 'trigger' });
		expect(sends(fake.calls)).toHaveLength(0);
	});
});
