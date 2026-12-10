import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vite-plus/test';

import { emptyTemplate } from '@/mail/starters/starters';
import type { TemplateInput } from '@/mail/templates/template-schema';
import { insertContact } from '@/server/contacts/testing';
import { createTestDb } from '@/server/db/test-db';
import { SAMPLE_EVENT } from '@/server/events/event';
import { ICS_CONTENT_TYPE, icsOf } from '@/server/events/ics';
import { confirmInvoices } from '@/server/invoices/confirm';
import { MAX_INVOICE_NOTE_LENGTH } from '@/server/invoices/limits';
import {
	insertInvoicePartner,
	setUpInvoiceClub,
	uploadInvoicePdf,
	useInvoiceStarter,
} from '@/server/invoices/testing';
import { graphRequestBytes } from '@/server/sending/mime';
import { APP_ORIGIN } from '@/server/templates/testing';
import { unsubscribePayload, unsubscribeTokenLength } from '@/server/unsubscribe/token';

import { setUpWaveClub } from './testing';
import { summarizeWave } from './waves';

// The Graph size probe passes through; the test reads the mail it measured.
vi.mock(import('@/server/sending/mime'), async (importOriginal) => {
	const actual = await importOriginal();
	return { ...actual, graphRequestBytes: vi.fn(actual.graphRequestBytes) };
});

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');
const FAMILY = 'familie-mit-langem-namen@example.org';
const EVERY_MEMBER = { contactIds: null, filters: {}, kind: 'member', query: '' } as const;
/** The length of a stand-in value but the note's. */
const STAND_IN_LENGTH = 100;

/**
 * A template with a placeholder in its subject and in its heading.
 *
 * @returns The template.
 */
function templateWithPlaceholders(): TemplateInput {
	return {
		...emptyTemplate({ name: 'Einladung', subject: 'Hallo {{contact.firstName}}' }),
		body: {
			blocks: [
				{
					content: [
						{ text: 'Hallo ', type: 'text' },
						{ attrs: { fallback: null, key: 'contact.firstName' }, type: 'placeholder' },
					],
					id: 'heading',
					level: 2,
					type: 'heading',
				},
			],
			kind: 'blocks',
			layout: { kind: 'standard' },
		},
	};
}

/**
 * The mail the last Graph size probe measured.
 *
 * @returns Its unsubscribe header, subject, HTML and text.
 */
function lastProbe(): { header: string; html: string; subject: string; text: string } {
	const [probe] = vi.mocked(graphRequestBytes).mock.lastCall ?? [];
	return {
		header: probe?.listUnsubscribe ?? '',
		html: probe?.html ?? '',
		subject: probe?.subject ?? '',
		text: probe?.text ?? '',
	};
}

/**
 * The longest run of a unit in a text.
 *
 * @param text The text.
 * @param unit The unit that repeats.
 * @returns The longest number of consecutive units; 0 without one.
 */
function longestRun(text: string, unit: string): number {
	let longest = 0;
	let from = text.indexOf(unit);
	while (from !== -1) {
		let end = from;
		while (text.startsWith(unit, end)) end += unit.length;
		longest = Math.max(longest, (end - from) / unit.length);
		from = text.indexOf(unit, end);
	}
	return longest;
}

/**
 * The files of the mail the last Graph size probe measured.
 *
 * @returns Their names, types and sizes.
 */
function lastProbeFiles(): { filename: string; contentType: string; size: number }[] {
	const [probe] = vi.mocked(graphRequestBytes).mock.lastCall ?? [];
	return (probe?.attachments ?? []).map(({ bytes, contentType, filename }) => ({
		contentType,
		filename,
		size: bytes.byteLength,
	}));
}

describe('the graph size probe of a wave', () => {
	it('measures the unsubscribe link of the longest token in the header and the mail', async () => {
		const c = await setUpWaveClub();
		for (const number of ['1', '22', '333']) {
			// oxlint-disable-next-line no-await-in-loop -- three members of one household, one after another
			await insertContact(c.db, { email: FAMILY, kind: 'member', memberNumber: number });
		}
		await insertContact(c.db, { email: 'solo@example.org', kind: 'member', memberNumber: '4' });
		const input = {
			attachmentIds: [],
			event: null,
			occasionId: c.occasionId,
			selection: EVERY_MEMBER,
		};
		await summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW);
		const household = unsubscribePayload(
			{ areaId: c.membersAreaId, occasionId: c.occasionId },
			['1', '22', '333'].map((number) => ({ contactKey: `nr:${number}`, kind: 'member' as const })),
		);
		const { header, html, text } = lastProbe();
		const prefix = `${APP_ORIGIN}/unsubscribe/`;

		expect(header).toBe(`${prefix}${'x'.repeat(unsubscribeTokenLength(household))}`);
		expect(html).toContain(`href="${header}"`);
		expect(text).toContain(header);
	});

	it('fills every value of a manual wave with the stand-in that escapes to the longest entity', async () => {
		const c = await setUpWaveClub({ template: templateWithPlaceholders() });
		await insertContact(c.db, { email: 'solo@example.org', kind: 'member', memberNumber: '4' });
		const input = {
			attachmentIds: [],
			event: null,
			occasionId: c.occasionId,
			selection: EVERY_MEMBER,
		};
		await summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW);
		const { html, subject, text } = lastProbe();

		expect(longestRun(html, '&quot;')).toBe(STAND_IN_LENGTH);
		expect(longestRun(text, '"')).toBe(STAND_IN_LENGTH);
		expect(longestRun(subject, '"')).toBe(STAND_IN_LENGTH);
	});

	it('carries the .ics of the event last, as long as the real file', async () => {
		const c = await setUpWaveClub();
		await insertContact(c.db, { email: 'solo@example.org', kind: 'member', memberNumber: '4' });
		const input = {
			attachmentIds: [],
			event: SAMPLE_EVENT,
			occasionId: c.occasionId,
			selection: EVERY_MEMBER,
		};
		await summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW);
		const real = icsOf(SAMPLE_EVENT, {
			host: new URL(APP_ORIGIN).host,
			stamp: new Date('2027-01-01T00:00:00Z'),
			waveId: crypto.randomUUID(),
		});

		expect(lastProbeFiles()).toStrictEqual([
			{
				contentType: ICS_CONTENT_TYPE,
				filename: 'Sommerfest.ics',
				size: new TextEncoder().encode(real).length,
			},
		]);
	});

	it('carries no .ics for an event without one', async () => {
		const c = await setUpWaveClub();
		await insertContact(c.db, { email: 'solo@example.org', kind: 'member', memberNumber: '4' });
		const input = {
			attachmentIds: [],
			event: { ...SAMPLE_EVENT, ics: false },
			occasionId: c.occasionId,
			selection: EVERY_MEMBER,
		};
		await summarizeWave(c.db, c.sender, input, APP_ORIGIN, NOW);

		expect(lastProbeFiles()).toStrictEqual([]);
	});

	it('fills the note of an invoice to its longest, the other values to their bound', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		await useInvoiceStarter(c);
		const contactId = await insertInvoicePartner(c.db, 'K-1');
		const file = await uploadInvoicePdf(c.db, c.sender, c.occasionId);
		const values = {
			amount: '10.00',
			currency: 'EUR',
			date: '2026-11-25',
			dueDate: '2026-12-09',
			note: '',
			number: 'RE-1',
		};
		const input = {
			invoices: [{ attachmentIds: [file], contactId, values }],
			notBefore: null,
			occasionId: c.occasionId,
			requestId: randomUUID(),
		};
		await confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW);
		const { html, subject, text } = lastProbe();

		expect(longestRun(html, '&quot;')).toBe(MAX_INVOICE_NOTE_LENGTH);
		expect(longestRun(text, '"')).toBe(MAX_INVOICE_NOTE_LENGTH);
		expect(longestRun(subject, '"')).toBe(STAND_IN_LENGTH);
	});
});
