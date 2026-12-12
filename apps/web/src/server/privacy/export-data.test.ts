import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { createArea } from '@/server/areas/areas';
import type { AuditAction } from '@/server/audit/audit';
import { writeAudit } from '@/server/audit/audit';
import { getBrand, saveBrand } from '@/server/brand/brand';
import type { ContactKind, Protection } from '@/server/contacts/fields';
import { customFieldKey } from '@/server/contacts/fields';
import { confirmMemberImport, previewMemberImport } from '@/server/contacts/import/members';
import { memberPayload } from '@/server/contacts/import/testing';
import { setFieldAreas } from '@/server/contacts/settings';
import { insertContact, setUpClub, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import {
	contactBounces,
	contactOptOuts,
	contactSuppressions,
	customFields,
	dateRuleMails,
	outboxEntries,
	waveContacts,
	waves,
} from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { SAMPLE_EVENT } from '@/server/events/event';
import { setUpInvoiceWave } from '@/server/invoices/testing';
import { insertOccasion } from '@/server/occasions/testing';
import type { Principal } from '@/server/permissions/principal';
import { ForbiddenError } from '@/server/permissions/principal';
import { confirmTestWave, insertWave, setUpWaveClub } from '@/server/waves/testing';

import type { ContactExport, ExportSubject } from './export-data';
import { collectContactExport, subjectWithNames } from './export-data';

/** 14:00 in Berlin on 2027-06-30. */
const NOW = new Date('2027-06-30T12:00:00Z');
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const SENT_AT = new Date('2027-05-01T08:01:00Z');

/** A club with an occasion in each area and a person who keeps the members. */
interface ExportClub {
	readonly db: Db;
	readonly admin: Principal;
	readonly membersAreaId: string;
	readonly partnersAreaId: string;
	/** `edit` in "Mitglieder", nothing in "Finanzen". */
	readonly keeper: Principal;
	/** An occasion of "Mitglieder" („Einladungen“). */
	readonly membersOccasionId: string;
	/** An occasion of "Finanzen" („Beiträge“). */
	readonly financeOccasionId: string;
}

/**
 * A club with the areas "Mitglieder" and "Finanzen", an occasion in each and a keeper of the
 * members, in a fresh test database.
 *
 * @returns The club.
 */
async function setUpExportClub(): Promise<ExportClub> {
	const db = await createTestDb();
	const { admin, membersAreaId, partnersAreaId } = await setUpClub(db);
	return {
		admin,
		db,
		financeOccasionId: await insertOccasion(db, admin, partnersAreaId, 'Beiträge'),
		keeper: await userWith(db, { [membersAreaId]: 'edit' }),
		membersAreaId,
		membersOccasionId: await insertOccasion(db, admin, membersAreaId, 'Einladungen'),
		partnersAreaId,
	};
}

/**
 * A custom field; its creation time keeps the order of the fields certain.
 *
 * @param db The database.
 * @param field The kind, the name, the protection and the creation time.
 * @returns The id of the field.
 */
async function insertField(
	db: Db,
	field: Readonly<{ kind: ContactKind; name: string; protection: Protection; createdAt: string }>,
): Promise<string> {
	const [row] = await db
		.insert(customFields)
		.values({
			...field,
			createdAt: new Date(field.createdAt),
			placeholderKey: field.name.toLowerCase(),
			type: 'text',
		})
		.returning({ id: customFields.id });
	if (row === undefined) throw new Error('Inserting the custom field returned no row.');
	return row.id;
}

/** One mail to a contact as the wave recorded it. */
interface MailSpec {
	readonly occasionId: string;
	readonly kind: ContactKind;
	readonly contactKey: string;
	readonly contactId: string | null;
	readonly email: string;
	readonly subject: string;
	readonly sentAt?: Date;
}

/**
 * A wave of an occasion with one sent mail and its contact.
 *
 * @param db The database.
 * @param mail The occasion, the contact as recorded, the subject and when it went.
 * @returns The id of the outbox entry.
 */
async function insertMail(db: Db, mail: MailSpec): Promise<string> {
	const waveId = await insertWave(db, mail.occasionId);
	await db
		.update(waves)
		.set({
			compiled: {
				html: [],
				preheader: [],
				slots: [],
				subject: [{ kind: 'text', value: mail.subject }],
				text: [],
			},
		})
		.where(eq(waves.id, waveId));
	const sentAt = mail.sentAt ?? SENT_AT;
	const [entry] = await db
		.insert(outboxEntries)
		.values({
			notBefore: sentAt,
			priority: 'personal',
			recipient: mail.email,
			sentAt,
			source: 'wave',
			sourceId: waveId,
			status: 'sent',
			waveId,
		})
		.returning({ id: outboxEntries.id });
	if (entry === undefined) throw new Error('Inserting the test entry returned no row.');
	await db.insert(waveContacts).values({
		contactId: mail.contactId,
		contactKey: mail.contactKey,
		email: mail.email,
		entryId: entry.id,
		kind: mail.kind,
		position: 0,
	});
	return entry.id;
}

/**
 * The export of a subject, which must succeed.
 *
 * @param db The database.
 * @param principal Who exports.
 * @param subject The contact, or a former contact by its number or address.
 * @returns The data of the export.
 */
async function exportOf(
	db: Db,
	principal: Principal,
	subject: Readonly<ExportSubject>,
): Promise<ContactExport> {
	const result = await collectContactExport(db, principal, subject, NOW);
	if (!result.ok) throw new Error(`The export failed: ${result.failure}`);
	return result.data;
}

/**
 * Protected member fields that only "Finanzen" sees: the exit date and a custom field
 * „Bankverbindung“.
 *
 * @param c The club.
 * @returns The id of the custom field.
 */
async function financeFields(c: ExportClub): Promise<string> {
	await setFieldAreas(c.db, c.admin, {
		areaIds: [c.partnersAreaId],
		fieldKey: 'exitDate',
		kind: 'member',
	});
	const id = await insertField(c.db, {
		createdAt: '2026-01-01T00:00:00Z',
		kind: 'member',
		name: 'Bankverbindung',
		protection: 'protected',
	});
	await setFieldAreas(c.db, c.admin, {
		areaIds: [c.partnersAreaId],
		fieldKey: customFieldKey(id),
		kind: 'member',
	});
	return id;
}

describe(subjectWithNames, () => {
	it('names a placeholder by its key and keeps the text', () => {
		expect(
			subjectWithNames({
				html: [],
				preheader: [],
				slots: [{ fallback: null, key: 'occasion.years' }],
				subject: [
					{ kind: 'text', value: 'Alles Gute zum ' },
					{ index: 0, kind: 'slot' },
					{ kind: 'text', value: '. Geburtstag' },
				],
				text: [],
			}),
		).toBe('Alles Gute zum {{occasion.years}}. Geburtstag');
	});

	it('writes a section with its parts and a placeholder without its fallback', () => {
		expect(
			subjectWithNames({
				html: [],
				preheader: [],
				slots: [
					{ fallback: '', key: 'contact.firstName' },
					{ fallback: 'Mitglied', key: 'contact.lastName' },
				],
				subject: [
					{ kind: 'text', value: 'Hallo' },
					{
						index: 0,
						kind: 'section',
						parts: [
							{ kind: 'text', value: ' ' },
							{ index: 0, kind: 'slot' },
						],
					},
					{ kind: 'text', value: ' ' },
					{ index: 1, kind: 'slot' },
				],
				text: [],
			}),
		).toBe('Hallo {{contact.firstName}} {{contact.lastName}}');
	});
});

describe(collectContactExport, () => {
	it('holds what the person may see and names the rest as gaps', async () => {
		const c = await setUpExportClub();
		const bankId = await financeFields(c);
		const memberId = await insertContact(c.db, {
			birthDate: '1980-05-17',
			customValues: { [bankId]: 'DE00 1234 5678' },
			email: 'anna@example.org',
			exitDate: '2030-12-31',
			firstName: 'Anna',
			kind: 'member',
			lastName: 'Abel',
			memberNumber: '4711',
			street: 'Lindenweg 3',
		});
		const key = { contactKey: 'nr:4711', kind: 'member' } as const;
		await c.db
			.insert(contactSuppressions)
			.values({ ...key, createdAt: new Date('2027-01-10T09:00:00Z') });
		await c.db.insert(contactOptOuts).values([
			{
				...key,
				areaId: c.membersAreaId,
				createdAt: new Date('2027-02-01T09:00:00Z'),
				scope: 'area',
			},
			{
				...key,
				createdAt: new Date('2027-02-02T09:00:00Z'),
				occasionId: c.membersOccasionId,
				scope: 'occasion',
			},
			{
				...key,
				createdAt: new Date('2027-02-03T09:00:00Z'),
				occasionId: c.financeOccasionId,
				scope: 'occasion',
			},
		]);
		await c.db.insert(contactBounces).values({
			...key,
			createdAt: new Date('2027-03-01T09:00:00Z'),
			email: 'anna@example.org',
			source: 'resend',
		});
		const recipient = { ...key, contactId: memberId, email: 'anna@example.org' };
		await insertMail(c.db, {
			...recipient,
			occasionId: c.membersOccasionId,
			subject: 'Sommerfest',
		});
		await insertMail(c.db, {
			...recipient,
			occasionId: c.financeOccasionId,
			subject: 'Beitragsrechnung',
		});
		const logbook = { ...key, contactId: memberId, occasionDate: '2027-05-17', year: 2027 };
		await c.db.insert(dateRuleMails).values([
			{ ...logbook, occasionId: c.membersOccasionId, state: 'stopped', years: 47 },
			{ ...logbook, occasionId: c.financeOccasionId, state: 'mail', years: 47 },
		]);
		const target = 'member:4711';
		await writeAudit(c.db, {
			action: 'contact.suppressed',
			actorUserId: c.keeper.userId,
			at: new Date('2027-01-10T09:00:00Z'),
			target,
		});
		await writeAudit(c.db, {
			action: 'contact.opted_out',
			actorUserId: c.keeper.userId,
			at: new Date('2027-02-02T09:00:00Z'),
			details: { occasionId: c.membersOccasionId },
			target,
		});
		await writeAudit(c.db, {
			action: 'contact.opted_out',
			actorUserId: null,
			at: new Date('2027-02-03T09:00:00Z'),
			details: { occasionId: c.financeOccasionId, scope: 'occasion' },
			target,
		});
		await writeAudit(c.db, {
			action: 'occasion.mail_stopped',
			actorUserId: c.admin.userId,
			at: new Date('2027-02-04T09:00:00Z'),
			details: { occasionId: c.financeOccasionId, year: 2027 },
			target,
		});
		await writeAudit(c.db, {
			action: 'occasion.mail_stopped',
			actorUserId: c.admin.userId,
			at: new Date('2027-02-05T09:00:00Z'),
			details: { occasionId: c.membersOccasionId, year: 2027 },
			target,
		});

		const data = await exportOf(c.db, c.keeper, { by: 'contact', contactId: memberId });

		expect(data).toStrictEqual({
			audit: [
				{ action: 'contact.suppressed', at: '2027-01-10T09:00:00.000Z' },
				{ action: 'contact.opted_out', at: '2027-02-02T09:00:00.000Z' },
				{ action: 'occasion.mail_stopped', at: '2027-02-05T09:00:00.000Z' },
			],
			bounces: [{ at: '2027-03-01T09:00:00.000Z', email: 'anna@example.org', source: 'resend' }],
			clubName: null,
			createdOn: '2027-06-30',
			fields: [
				{ label: { field: 'memberNumber' }, value: '4711' },
				{ label: { field: 'firstName' }, value: 'Anna' },
				{ label: { field: 'lastName' }, value: 'Abel' },
				{ label: { field: 'email' }, value: 'anna@example.org' },
				{ label: { field: 'gender' }, value: 'unspecified' },
				{ label: { field: 'birthDate' }, value: '1980-05-17' },
				{ label: { field: 'street' }, value: 'Lindenweg 3' },
			],
			former: false,
			gaps: {
				areaNames: ['Finanzen'],
				fields: [
					{ areaNames: ['Finanzen'], name: { field: 'exitDate' } },
					{ areaNames: ['Finanzen'], name: { custom: 'Bankverbindung' } },
				],
			},
			kind: 'member',
			logbook: [{ occasionName: 'Einladungen', state: 'stopped', year: 2027 }],
			mails: [
				{
					areaName: 'Mitglieder',
					at: '2027-05-01T08:01:00.000Z',
					email: 'anna@example.org',
					event: null,
					invoice: null,
					occasionName: 'Einladungen',
					status: 'sent',
					subject: 'Sommerfest',
				},
			],
			optOuts: [
				{ areaName: 'Mitglieder', at: '2027-02-01T09:00:00.000Z', occasionName: null },
				// Every opt-out is listed, also one of an occasion the person may not read.
				{ areaName: 'Finanzen', at: '2027-02-03T09:00:00.000Z', occasionName: 'Beiträge' },
				{ areaName: 'Mitglieder', at: '2027-02-02T09:00:00.000Z', occasionName: 'Einladungen' },
			],
			retention: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 },
			suppression: { at: '2027-01-10T09:00:00.000Z' },
		});

		// Nothing of "Finanzen" reaches the mails, the logbook, the log and the fields; the opt-outs
		// are the exception (they are listed in full), and nobody who acted reaches the file.
		const { fields, audit, logbook: logbookOf, mails } = data;

		expect(JSON.stringify({ audit, fields, logbook: logbookOf, mails })).not.toMatch(
			/DE00|2030-12-31|Beitragsrechnung|Beiträge/u,
		);
		expect(JSON.stringify(data)).not.toContain(c.keeper.userId);
	});

	it('names the same gaps for two members, whatever each of them has', async () => {
		const c = await setUpExportClub();
		const bankId = await financeFields(c);
		const anna = await insertContact(c.db, {
			customValues: { [bankId]: 'DE00 1234 5678' },
			email: 'anna@example.org',
			kind: 'member',
			memberNumber: '1',
		});
		const ben = await insertContact(c.db, { kind: 'member', memberNumber: '2' });
		await insertMail(c.db, {
			contactId: anna,
			contactKey: 'nr:1',
			email: 'anna@example.org',
			kind: 'member',
			occasionId: c.financeOccasionId,
			subject: 'Beitragsrechnung',
		});

		const first = await exportOf(c.db, c.keeper, { by: 'contact', contactId: anna });
		const second = await exportOf(c.db, c.keeper, { by: 'contact', contactId: ben });

		expect(first.gaps).toStrictEqual(second.gaps);
		expect(first.gaps.areaNames).toStrictEqual(['Finanzen']);
		expect(first.mails).toStrictEqual([]);
	});

	it('lists the groups, tags, invoice e-mail and custom fields of a partner by name', async () => {
		const c = await setUpExportClub();
		const { areaId: boardAreaId } = await createArea(c.db, c.admin, 'Vorstand');
		const sector = await insertField(c.db, {
			createdAt: '2026-01-01T00:00:00Z',
			kind: 'partner',
			name: 'Branche',
			protection: 'base',
		});
		const contract = await insertField(c.db, {
			createdAt: '2026-01-02T00:00:00Z',
			kind: 'partner',
			name: 'Vertrag bis',
			protection: 'protected',
		});
		const rating = await insertField(c.db, {
			createdAt: '2026-01-03T00:00:00Z',
			kind: 'partner',
			name: 'Bonität',
			protection: 'protected',
		});
		await setFieldAreas(c.db, c.admin, {
			areaIds: [boardAreaId],
			fieldKey: customFieldKey(rating),
			kind: 'partner',
		});
		const partnerId = await insertContact(c.db, {
			city: 'Musterstadt',
			customValues: { [contract]: '2028-12-31', [rating]: 'schwach', [sector]: 'Bau' },
			customerNumber: 'K-7',
			email: 'info@koerner.example.org',
			groups: ['Sponsoren'],
			invoiceEmail: 'rechnung@koerner.example.org',
			kind: 'partner',
			organization: 'Körner GmbH',
			tags: ['Gold', 'Bande'],
		});
		const partnerKeeper = await userWith(c.db, { [c.partnersAreaId]: 'edit' });

		const data = await exportOf(c.db, partnerKeeper, { by: 'contact', contactId: partnerId });

		expect(data.fields).toStrictEqual([
			{ label: { field: 'customerNumber' }, value: 'K-7' },
			{ label: { field: 'organization' }, value: 'Körner GmbH' },
			{ label: { field: 'email' }, value: 'info@koerner.example.org' },
			{ label: { field: 'invoiceEmail' }, value: 'rechnung@koerner.example.org' },
			{ label: { field: 'gender' }, value: 'unspecified' },
			{ label: { field: 'city' }, value: 'Musterstadt' },
			{ label: { field: 'groups' }, value: 'Sponsoren' },
			{ label: { field: 'tags' }, value: 'Gold, Bande' },
			{ label: { custom: 'Branche' }, value: 'Bau' },
			{ label: { custom: 'Vertrag bis' }, value: '2028-12-31' },
		]);
		expect(data.gaps).toStrictEqual({
			areaNames: ['Mitglieder', 'Vorstand'],
			fields: [{ areaNames: ['Vorstand'], name: { custom: 'Bonität' } }],
		});
		expect(JSON.stringify(data)).not.toContain('schwach');
	});

	it('shows only the log entries whose areas, occasions and fields the person sees', async () => {
		const c = await setUpExportClub();
		const { areaId: boardAreaId } = await createArea(c.db, c.admin, 'Vorstand');
		const rating = await insertField(c.db, {
			createdAt: '2026-01-01T00:00:00Z',
			kind: 'partner',
			name: 'Bonität',
			protection: 'protected',
		});
		await setFieldAreas(c.db, c.admin, {
			areaIds: [boardAreaId],
			fieldKey: customFieldKey(rating),
			kind: 'partner',
		});
		await setFieldAreas(c.db, c.admin, {
			areaIds: [boardAreaId],
			fieldKey: 'birthDate',
			kind: 'partner',
		});
		const partnerId = await insertContact(c.db, { customerNumber: 'K-7', kind: 'partner' });
		const partnerKeeper = await userWith(c.db, { [c.partnersAreaId]: 'edit' });
		const target = 'partner:K-7';
		let minute = 0;
		/**
		 * Logs an entry a minute after the one before.
		 *
		 * @param entry The action, its details and its target; `partner:K-7` by default.
		 */
		const log = async (
			entry: Readonly<{
				action: AuditAction;
				details?: Readonly<Record<string, unknown>>;
				target?: string;
			}>,
		): Promise<void> => {
			minute += 1;
			await writeAudit(c.db, {
				actorUserId: partnerKeeper.userId,
				at: new Date(Date.UTC(2027, 0, 1, 9, minute)),
				target,
				...entry,
			});
		};
		await log({ action: 'partner.created', target: `contact:${partnerId}` });
		await log({
			action: 'partner.updated',
			details: { fields: ['organization', 'street', 'tags'] },
		});
		await log({ action: 'partner.updated', details: { fields: ['email', `custom:${rating}`] } });
		await log({ action: 'partner.updated', details: { fields: ['birthDate'] } });
		await log({ action: 'contact.opted_out', details: { areaId: c.partnersAreaId } });
		await log({ action: 'contact.opted_out', details: { occasionId: c.membersOccasionId } });
		await log({
			action: 'contact.unsubscribed',
			details: { areaId: c.membersAreaId, scope: 'area' },
		});
		await log({
			action: 'contact.unsubscribed',
			details: { areaId: c.partnersAreaId, scope: 'area' },
		});
		await log({
			action: 'contact.opted_out',
			details: { areaId: c.partnersAreaId, reason: 'complaint' },
		});
		await log({ action: 'contact.exported', details: { former: true } });
		await log({ action: 'contact.suppressed' });
		await log({ action: 'contact.bounce_cleared', details: { source: 'graph' } });
		await log({ action: 'wave.entry_resent' });
		await log({ action: 'contact.unsuppressed', details: { unknown: 'x' } });
		await log({ action: 'contact.suppressed', target: 'partner:K-8' });
		await log({ action: 'contact.suppressed', target: 'member:K-7' });
		await log({
			action: 'contact.orphan_deleted',
			details: { entry: 'optOut', occasionId: randomUUID() },
		});
		await log({ action: 'contact.orphan_deleted', details: { entry: 'suppression' } });

		const data = await exportOf(c.db, partnerKeeper, { by: 'contact', contactId: partnerId });

		expect(data.audit).toStrictEqual([
			{ action: 'partner.created', at: '2027-01-01T09:01:00.000Z' },
			{ action: 'partner.updated', at: '2027-01-01T09:02:00.000Z' },
			{ action: 'contact.opted_out', at: '2027-01-01T09:05:00.000Z' },
			{ action: 'contact.unsubscribed', at: '2027-01-01T09:08:00.000Z' },
			{ action: 'contact.opted_out', at: '2027-01-01T09:09:00.000Z' },
			{ action: 'contact.exported', at: '2027-01-01T09:10:00.000Z' },
			{ action: 'contact.suppressed', at: '2027-01-01T09:11:00.000Z' },
			{ action: 'contact.bounce_cleared', at: '2027-01-01T09:12:00.000Z' },
			{ action: 'contact.orphan_deleted', at: '2027-01-01T09:18:00.000Z' },
		]);
	});

	it('finds the mails of a contact by its key and by its id, not by its address', async () => {
		const c = await setUpExportClub();
		const anna = await insertContact(c.db, {
			email: 'anna@example.org',
			kind: 'member',
			memberNumber: '4711',
		});
		const ben = await insertContact(c.db, {
			email: 'anna@example.org',
			kind: 'member',
			memberNumber: '4712',
		});
		const mail = {
			email: 'anna@example.org',
			kind: 'member',
			occasionId: c.membersOccasionId,
		} as const;
		await insertMail(c.db, {
			...mail,
			contactId: randomUUID(),
			contactKey: 'nr:4711',
			sentAt: new Date('2027-01-01T08:00:00Z'),
			subject: 'Vor dem Neu-Import',
		});
		await insertMail(c.db, {
			...mail,
			contactId: ben,
			contactKey: 'nr:4712',
			sentAt: new Date('2027-02-01T08:00:00Z'),
			subject: 'An Ben',
		});
		await insertMail(c.db, {
			...mail,
			contactId: anna,
			contactKey: 'nr:4711',
			sentAt: new Date('2027-03-01T08:00:00Z'),
			subject: 'An Anna',
		});

		const data = await exportOf(c.db, c.keeper, { by: 'contact', contactId: anna });

		expect(data.mails.map(({ subject }) => subject)).toStrictEqual([
			'Vor dem Neu-Import',
			'An Anna',
		]);
	});

	it('finds the mail of a partner from before its address changed by its id', async () => {
		const c = await setUpExportClub();
		const partnerId = await insertContact(c.db, { email: 'neu@example.org', kind: 'partner' });
		await insertMail(c.db, {
			contactId: partnerId,
			contactKey: 'email:alt@example.org',
			email: 'alt@example.org',
			kind: 'partner',
			occasionId: c.financeOccasionId,
			subject: 'Rundschreiben',
		});
		const partnerKeeper = await userWith(c.db, { [c.partnersAreaId]: 'edit' });

		const data = await exportOf(c.db, partnerKeeper, { by: 'contact', contactId: partnerId });

		expect(data.mails).toStrictEqual([
			expect.objectContaining({ email: 'alt@example.org', subject: 'Rundschreiben' }),
		]);
	});

	it('gives an invoice mail its number, amount, currency, due date and files', async () => {
		const c = await setUpInvoiceWave(
			{
				amount: '1234.56',
				currency: 'EUR',
				date: '2026-11-25',
				dueDate: '2026-12-09',
				note: 'Danke für das Sommerfest!',
				number: 'RE-1',
			},
			new Date('2026-11-26T09:00:00Z'),
		);

		const data = await exportOf(c.db, c.editor, { by: 'contact', contactId: c.contactId });

		expect(data.mails).toStrictEqual([
			expect.objectContaining({
				areaName: 'Finanzen',
				email: 'k-k-1@example.test',
				event: null,
				invoice: {
					amount: '1234.56',
					currency: 'EUR',
					dueDate: '2026-12-09',
					files: ['rechnung.pdf'],
					number: 'RE-1',
				},
				occasionName: 'Rechnungen',
				status: 'planned',
			}),
		]);
	});

	it('gives a mail of a wave with an event its title and start', async () => {
		const c = await setUpWaveClub();
		const memberId = await insertContact(c.db, {
			email: 'anna@example.org',
			kind: 'member',
			memberNumber: '1',
		});
		await confirmTestWave(c, new Date('2026-12-11T12:00:00Z'), [], SAMPLE_EVENT);

		const data = await exportOf(c.db, c.editor, { by: 'contact', contactId: memberId });

		expect(data.mails).toStrictEqual([
			expect.objectContaining({
				event: { start: SAMPLE_EVENT.start, title: SAMPLE_EVENT.title },
				invoice: null,
				subject: 'Sommerfest',
			}),
		]);
	});

	it('collects a former member by number after an import removed it', async () => {
		const c = await setUpExportClub();
		const anna = await insertContact(c.db, {
			email: 'anna@example.org',
			kind: 'member',
			memberNumber: '4711',
		});
		await insertContact(c.db, { email: 'ben@example.org', kind: 'member', memberNumber: '4712' });
		await insertMail(c.db, {
			contactId: anna,
			contactKey: 'nr:4711',
			email: 'anna@example.org',
			kind: 'member',
			occasionId: c.membersOccasionId,
			subject: 'Sommerfest',
		});
		await c.db.insert(contactSuppressions).values({
			contactKey: 'nr:4711',
			createdAt: new Date('2027-01-10T09:00:00Z'),
			kind: 'member',
		});
		await c.db.insert(dateRuleMails).values({
			contactId: anna,
			contactKey: 'nr:4711',
			occasionDate: '2027-05-17',
			occasionId: c.membersOccasionId,
			reason: 'noEmail',
			state: 'noAddress',
			year: 2027,
			years: 47,
		});
		await writeAudit(c.db, {
			action: 'contact.suppressed',
			actorUserId: c.keeper.userId,
			at: new Date('2027-01-10T09:00:00Z'),
			target: 'member:4711',
		});
		const payload = memberPayload([['4712', 'Ben', 'Beispiel', 'ben@example.org']]);
		const preview = await previewMemberImport(c.db, c.keeper, payload, NOW);
		const imported = await confirmMemberImport(
			c.db,
			c.keeper,
			payload,
			{ confirmedDeletions: preview.confirmation.deletions, stockVersion: preview.stockVersion },
			NOW,
		);

		expect(imported).toMatchObject({ counts: { removed: 1 }, ok: true });

		const data = await exportOf(c.db, c.keeper, {
			by: 'key',
			email: null,
			kind: 'member',
			number: '4711',
		});

		expect(data).toMatchObject({
			audit: [{ action: 'contact.suppressed', at: '2027-01-10T09:00:00.000Z' }],
			fields: null,
			former: true,
			gaps: { areaNames: ['Finanzen'] },
			kind: 'member',
			logbook: [{ occasionName: 'Einladungen', state: 'noAddress', year: 2027 }],
			mails: [{ subject: 'Sommerfest' }],
			suppression: { at: '2027-01-10T09:00:00.000Z' },
		});
	});

	it('points to the contact when a contact of the stock has the number', async () => {
		const c = await setUpExportClub();
		const anna = await insertContact(c.db, { kind: 'member', memberNumber: '4711' });

		await expect(
			collectContactExport(
				c.db,
				c.keeper,
				{ by: 'key', email: null, kind: 'member', number: ' 4711 ' },
				NOW,
			),
		).resolves.toStrictEqual({ contactId: anna, failure: 'current', ok: false });
	});

	it('answers nothing for a number without data', async () => {
		const c = await setUpExportClub();

		await expect(
			collectContactExport(
				c.db,
				c.keeper,
				{ by: 'key', email: null, kind: 'member', number: '4711' },
				NOW,
			),
		).resolves.toStrictEqual({ areaNames: ['Finanzen'], failure: 'nothing', ok: false });
	});

	it('answers nothing when the only data lies in areas the person may not read', async () => {
		const c = await setUpExportClub();
		await insertMail(c.db, {
			contactId: null,
			contactKey: 'nr:4711',
			email: 'anna@example.org',
			kind: 'member',
			occasionId: c.financeOccasionId,
			subject: 'Beitragsrechnung',
		});

		await expect(
			collectContactExport(
				c.db,
				c.keeper,
				{ by: 'key', email: null, kind: 'member', number: '4711' },
				NOW,
			),
		).resolves.toStrictEqual({ areaNames: ['Finanzen'], failure: 'nothing', ok: false });
	});

	it('finds a former partner by its normalized address and names the club', async () => {
		const c = await setUpExportClub();
		const { brand, version } = await getBrand(c.db);
		await saveBrand(c.db, c.admin, { brand: { ...brand, name: 'TSV Beispiel' }, version });
		await c.db.insert(contactSuppressions).values({
			contactKey: 'email:alt@example.org',
			createdAt: new Date('2027-01-10T09:00:00Z'),
			kind: 'partner',
		});
		const partnerKeeper = await userWith(c.db, { [c.partnersAreaId]: 'edit' });

		const data = await exportOf(c.db, partnerKeeper, {
			by: 'key',
			email: ' Alt@Example.org ',
			kind: 'partner',
			number: null,
		});

		expect(data).toMatchObject({
			audit: [],
			clubName: 'TSV Beispiel',
			fields: null,
			former: true,
			kind: 'partner',
			suppression: { at: '2027-01-10T09:00:00.000Z' },
		});
	});

	it('refuses a former contact without a number or an address, or with both', async () => {
		const c = await setUpExportClub();
		const partnerKeeper = await userWith(c.db, {
			[c.membersAreaId]: 'edit',
			[c.partnersAreaId]: 'edit',
		});
		const subjects: readonly ExportSubject[] = [
			{ by: 'key', email: null, kind: 'member', number: null },
			{ by: 'key', email: null, kind: 'member', number: '  ' },
			{ by: 'key', email: 'anna@example.org', kind: 'member', number: null },
			{ by: 'key', email: 'anna@example.org', kind: 'member', number: '4711' },
			{ by: 'key', email: null, kind: 'partner', number: null },
			{ by: 'key', email: ' ', kind: 'partner', number: null },
			{ by: 'key', email: 'info@example.org', kind: 'partner', number: 'K-7' },
		];

		for (const subject of subjects) {
			// oxlint-disable-next-line no-await-in-loop -- one subject after the other
			await expect(collectContactExport(c.db, partnerKeeper, subject, NOW)).resolves.toStrictEqual({
				failure: 'invalid',
				ok: false,
			});
		}
	});

	it('refuses without edit in the area of the kind, also an admin without area rights', async () => {
		const c = await setUpExportClub();
		const memberId = await insertContact(c.db, { kind: 'member', memberNumber: '4711' });
		const partnerId = await insertContact(c.db, { customerNumber: 'K-7', kind: 'partner' });
		const reader = await userWith(c.db, { [c.membersAreaId]: 'read', [c.partnersAreaId]: 'read' });
		const admin = await userWith(c.db, {}, { isAdmin: true });
		const member = { by: 'contact', contactId: memberId } as const;
		const former = { by: 'key', email: null, kind: 'partner', number: 'K-8' } as const;

		await expect(collectContactExport(c.db, reader, member, NOW)).rejects.toThrow(ForbiddenError);
		await expect(collectContactExport(c.db, admin, member, NOW)).rejects.toThrow(ForbiddenError);
		await expect(
			collectContactExport(c.db, c.keeper, { by: 'contact', contactId: partnerId }, NOW),
		).rejects.toThrow(ForbiddenError);
		await expect(collectContactExport(c.db, c.keeper, former, NOW)).rejects.toThrow(ForbiddenError);
		await expect(collectContactExport(c.db, admin, former, NOW)).rejects.toThrow(ForbiddenError);
	});

	it('answers gone for an unknown contact', async () => {
		const c = await setUpExportClub();

		await expect(
			collectContactExport(c.db, c.keeper, { by: 'contact', contactId: UNKNOWN_ID }, NOW),
		).resolves.toStrictEqual({ failure: 'gone', ok: false });
		await expect(
			collectContactExport(c.db, c.keeper, { by: 'contact', contactId: 'kein-kontakt' }, NOW),
		).resolves.toStrictEqual({ failure: 'gone', ok: false });
	});
});
