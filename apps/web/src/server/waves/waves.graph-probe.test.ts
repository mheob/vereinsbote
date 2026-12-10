import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { emptyTemplate } from '@/mail/starters/starters';
import type { TemplateInput } from '@/mail/templates/template-schema';
import { insertContact } from '@/server/contacts/testing';
import { occasions } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { SAMPLE_EVENT } from '@/server/events/event';
import { ICS_CONTENT_TYPE, icsOf } from '@/server/events/ics';
import { confirmInvoices } from '@/server/invoices/confirm';
import type { InvoiceValuesInput } from '@/server/invoices/limits';
import {
	insertInvoicePartner,
	setUpInvoiceClub,
	uploadInvoicePdf,
	useInvoiceStarter,
} from '@/server/invoices/testing';
import { graphRequestBytes } from '@/server/sending/mime';
import { getTemplate } from '@/server/templates/templates';
import { APP_ORIGIN, saveTemplate } from '@/server/templates/testing';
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
/** The length of a stand-in value. */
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
 * Gives the club's occasion a template of this body and subject.
 *
 * @param c The invoice club.
 * @param input The template.
 */
async function useTemplate(
	c: Awaited<ReturnType<typeof setUpInvoiceClub>>,
	input: TemplateInput,
): Promise<void> {
	const [occasion] = await c.db.select().from(occasions).where(eq(occasions.id, c.occasionId));
	const template = await getTemplate(c.db, c.editor, occasion?.templateId ?? '');
	await saveTemplate(
		c.db,
		c.editor,
		template.id,
		{
			...input,
			salutationForm: template.salutationForm,
			salutationTexts: template.salutationTexts,
		},
		template.version,
	);
}

/**
 * Confirms one invoice of a club for its partner `K-1`, with a PDF of its own.
 *
 * @param c The invoice club.
 * @param extra Values that replace the invoice's number `RE-1` and its other defaults.
 * @param invoiceEmail The partner's invoice e-mail, if any.
 * @returns The result of the confirmation.
 */
async function confirmWith(
	c: Awaited<ReturnType<typeof setUpInvoiceClub>>,
	extra: Partial<InvoiceValuesInput>,
	invoiceEmail?: string,
): ReturnType<typeof confirmInvoices> {
	const contactId = await insertInvoicePartner(c.db, 'K-1', invoiceEmail);
	const file = await uploadInvoicePdf(c.db, c.sender, c.occasionId);
	const values = {
		amount: '10.00',
		currency: 'EUR',
		date: '2026-11-25',
		dueDate: '2026-12-09',
		note: '',
		number: 'RE-1',
		...extra,
	};
	return confirmInvoices(
		c.db,
		c.sender,
		{
			invoices: [{ attachmentIds: [file], contactId, values }],
			notBefore: null,
			occasionId: c.occasionId,
			requestId: randomUUID(),
		},
		APP_ORIGIN,
		NOW,
	);
}

/**
 * Confirms an invoice with the starter "Rechnung".
 *
 * @param extra Values that replace the defaults.
 * @param invoiceEmail The partner's invoice e-mail, if any.
 * @returns The club and the result of the confirmation.
 */
async function confirmedInvoice(
	extra: Partial<InvoiceValuesInput>,
	invoiceEmail?: string,
): Promise<{ confirmed: Awaited<ReturnType<typeof confirmInvoices>> }> {
	const c = await setUpInvoiceClub(await createTestDb());
	await useInvoiceStarter(c);
	return { confirmed: await confirmWith(c, extra, invoiceEmail) };
}

/**
 * The mail the last Graph size probe measured.
 *
 * @returns Its unsubscribe header, recipient, subject, HTML and text.
 */
function lastProbe(): {
	header: string;
	html: string;
	subject: string;
	text: string;
	to: string;
} {
	const [probe] = vi.mocked(graphRequestBytes).mock.lastCall ?? [];
	if (probe === undefined) throw new Error('No Graph size probe ran.');
	return {
		header: probe.listUnsubscribe ?? '',
		html: probe.html,
		subject: probe.subject,
		text: probe.text,
		to: probe.to,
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
	beforeEach(() => {
		vi.mocked(graphRequestBytes).mockClear();
	});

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

	it('probes an invoice with its own values', async () => {
		const c = await confirmedInvoice({ note: 'Bitte "zeitnah" überweisen & danken' });
		const { html, subject } = lastProbe();

		expect(html).toContain('Bitte &quot;zeitnah&quot; überweisen &amp; danken');
		expect(subject).toContain('RE-1');
		expect(longestRun(html, '&quot;')).toBe(1);
		expect(html).not.toContain('/unsubscribe/');
		expect(c.confirmed).toMatchObject({ mails: 1 });
	});

	it('leaves an empty note out of the probe', async () => {
		await confirmedInvoice({ note: '' });
		const { html, subject, text } = lastProbe();

		expect(subject).toContain('RE-1');
		expect(longestRun(html, '&quot;')).toBe(0);
		expect(longestRun(text, '"')).toBe(0);
	});

	it("probes an invoice with the partner's invoice address as its recipient", async () => {
		await confirmedInvoice({ note: '' }, 'buchhaltung-mit-langem-namen@example.org');

		expect(lastProbe().to).toBe('buchhaltung-mit-langem-namen@example.org');
	});

	it('probes a manual wave with the sender as its recipient', async () => {
		const c = await setUpWaveClub();
		await insertContact(c.db, { email: 'solo@example.org', kind: 'member', memberNumber: '4' });
		await summarizeWave(
			c.db,
			c.sender,
			{ attachmentIds: [], event: null, occasionId: c.occasionId, selection: EVERY_MEMBER },
			APP_ORIGIN,
			NOW,
		);

		expect(lastProbe().to).toBe('verein@example.org');
	});

	it('fills a value the partner lacks with its stand-in and still confirms', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		await useTemplate(c, templateWithPlaceholders());
		const confirmed = await confirmWith(c, { note: '' });
		const { html } = lastProbe();

		expect(longestRun(html, '&quot;')).toBe(STAND_IN_LENGTH);
		expect(confirmed).toMatchObject({ mails: 1 });
	});
});
