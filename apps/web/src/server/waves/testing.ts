/*
 * Fixtures of the wave tests: a club with an occasion of its own, and a wave row for tests that
 * only need one to exist. For tests only.
 */
import { randomUUID } from 'node:crypto';

import { asc, eq } from 'drizzle-orm';

import { DEFAULT_SALUTATIONS } from '@/mail/placeholders/salutation';
import { emptyTemplate } from '@/mail/starters/starters';
import type { TemplateInput } from '@/mail/templates/template-schema';
import { setUpClub, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { occasions, outboxEntries, waves } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { WaveEvent } from '@/server/events/event';
import type { OccasionKind } from '@/server/occasions/limits';
import { createOccasion } from '@/server/occasions/testing';
import type { Principal } from '@/server/permissions/principal';
import { graphConnection, resendConnection, senderOn } from '@/server/sending/testing';
import { APP_ORIGIN, createTemplate } from '@/server/templates/testing';

import { confirmWave } from './waves';

interface WaveClub {
	readonly db: Db;
	readonly admin: Principal;
	readonly membersAreaId: string;
	readonly partnersAreaId: string;
	/** `send` in "Mitglieder". */
	readonly sender: Principal;
	/** `edit` in "Mitglieder": may change the template, not send. */
	readonly editor: Principal;
	readonly connectionId: string;
	/** The sender of the occasion, released to "Mitglieder". */
	readonly senderId: string;
	readonly templateId: string;
	/** An occasion of "Mitglieder". */
	readonly occasionId: string;
}

interface WaveClubOptions {
	readonly kind?: OccasionKind;
	readonly unsubscribe?: boolean;
	readonly template?: TemplateInput;
	readonly provider?: 'graph' | 'resend';
}

/**
 * A club with an occasion in "Mitglieder" (a circular with the unsubscribe link by default), its
 * template, a sender on a Graph connection (or Resend), and users who may send or edit there.
 *
 * @param db A migrated, empty database.
 * @param options The kind, the link, the template and the provider of the occasion.
 * @returns The club.
 */
async function setUpWaveClubOn(db: Db, options: Readonly<WaveClubOptions> = {}): Promise<WaveClub> {
	const { admin, membersAreaId, partnersAreaId } = await setUpClub(db);
	const editor = await userWith(db, { [membersAreaId]: 'edit' });
	const sender = await userWith(db, { [membersAreaId]: 'send' });
	const connectionId =
		options.provider === 'resend'
			? await resendConnection(db, admin)
			: await graphConnection(db, admin);
	const senderId = await senderOn(db, admin, connectionId, 'verein@example.org', [membersAreaId]);
	const template = options.template ?? emptyTemplate({ name: 'Einladung', subject: 'Sommerfest' });
	const { id: templateId } = await createTemplate(db, editor, membersAreaId, template);
	const kind = options.kind ?? 'circular';
	const { id: occasionId } = await createOccasion(db, editor, membersAreaId, {
		dateRule: null,
		documentType: null,
		kind,
		name: 'Einladungen',
		senderId,
		templateId,
		unsubscribe: options.unsubscribe ?? kind === 'circular',
	});
	return {
		admin,
		connectionId,
		db,
		editor,
		membersAreaId,
		occasionId,
		partnersAreaId,
		sender,
		senderId,
		templateId,
	};
}

/**
 * The club of `setUpWaveClubOn` in a fresh test database.
 *
 * @param options The kind, the link, the template and the provider of the occasion.
 * @returns The club.
 */
async function setUpWaveClub(options: Readonly<WaveClubOptions> = {}): Promise<WaveClub> {
	return setUpWaveClubOn(await createTestDb(), options);
}

/**
 * A wave of an occasion without entries, as a row: for tests that only need one to exist.
 *
 * @param db The test database or a transaction.
 * @param occasionId The occasion.
 * @param options When the wave was made, the key of its flow and, for an automatic wave, the day of
 *   the occasion; now, a fresh key and none by default.
 * @returns The id of the wave.
 */
async function insertWave(
	db: Db,
	occasionId: string,
	options: Readonly<{ createdAt?: Date; occasionDay?: string; requestId?: string }> = {},
): Promise<string> {
	const [occasion] = await db.select().from(occasions).where(eq(occasions.id, occasionId));
	if (occasion === undefined) throw new Error('The occasion of the test wave does not exist.');
	const [row] = await db
		.insert(waves)
		.values({
			areaId: occasion.areaId,
			compiled: { html: [], preheader: [], slots: [], subject: [], text: [] },
			createdAt: options.createdAt ?? new Date(),
			kind: occasion.kind,
			occasionDay: options.occasionDay ?? null,
			occasionId,
			requestId: options.requestId ?? randomUUID(),
			salutationTexts: DEFAULT_SALUTATIONS.du,
			senderId: occasion.senderId,
			templateId: occasion.templateId,
			templateVersion: 1,
			unsubscribe: occasion.unsubscribe,
		})
		.returning({ id: waves.id });
	if (row === undefined) throw new Error('Inserting the test wave returned no row.');
	return row.id;
}

/**
 * Confirms a wave of the club's occasion for every member, sent at once.
 *
 * @param c The club.
 * @param now The instant of the confirmation.
 * @param attachmentIds The files of the flow.
 * @param event The event of the wave; none by default.
 * @returns The id of the wave.
 * @throws {Error} When the confirmation made no wave.
 */
// oxlint-disable-next-line max-params -- the club, the clock, the files and the event
async function confirmTestWave(
	c: WaveClub,
	now: Date,
	attachmentIds: readonly string[] = [],
	event: WaveEvent | null = null,
): Promise<string> {
	const confirmed = await confirmWave(
		c.db,
		c.sender,
		{
			attachmentIds,
			event,
			notBefore: null,
			occasionId: c.occasionId,
			requestId: randomUUID(),
			selection: { contactIds: null, filters: {}, kind: 'member', query: '' },
		},
		APP_ORIGIN,
		now,
	);
	if (!('waveId' in confirmed)) throw new Error(`The test wave was refused: ${confirmed.refused}`);
	return confirmed.waveId;
}

/**
 * The outbox entries of a wave, ordered by id.
 *
 * @param db The database.
 * @param waveId The wave.
 * @returns Their ids.
 */
async function waveEntryIds(db: Db, waveId: string): Promise<string[]> {
	const rows = await db
		.select({ id: outboxEntries.id })
		.from(outboxEntries)
		.where(eq(outboxEntries.waveId, waveId))
		.orderBy(asc(outboxEntries.id));
	return rows.map(({ id }) => id);
}

export { confirmTestWave, insertWave, setUpWaveClub, setUpWaveClubOn, waveEntryIds };
export type { WaveClub };
