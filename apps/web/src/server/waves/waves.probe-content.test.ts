import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import type { CompiledMail, MailSource } from '@/mail/render/compile';
import { compileMail } from '@/mail/render/compile';
import { GRAPH_REQUEST_LIMIT_BYTES } from '@/server/sending/mime';

import type { ProbeContent, WaveSender } from './waves';
import { contentTooLargeForGraph, filledWithValues } from './waves';

const ORIGIN = 'https://verein.example.org';
const NOW = new Date('2026-11-26T09:00:00.000Z');
const GRAPH_SENDER: WaveSender = {
	displayName: 'Verein',
	email: 'verein@example.org',
	id: 'sender-1',
	provider: 'graph',
	replyTo: null,
	scope: 'sender:sender-1',
};

/**
 * Compiles a mail with a text block of one paragraph that holds the placeholders given.
 *
 * @param subject The subject.
 * @param keys The placeholder keys of the paragraph, in order.
 * @param lead The text before them; without any, a placeholder stands alone in its paragraph.
 * @returns The compiled mail.
 */
async function compiled(
	subject: string,
	keys: readonly string[],
	lead = '',
): Promise<CompiledMail> {
	const content = [
		...(lead === '' ? [] : [{ text: lead, type: 'text' as const }]),
		...keys.map((key) => ({ attrs: { fallback: null, key }, type: 'placeholder' as const })),
	];
	const source: MailSource = {
		body: {
			blocks: [
				{
					doc: { content: [{ content, type: 'paragraph' }], type: 'doc' },
					id: 'b1',
					type: 'text',
				},
			],
			kind: 'blocks',
			layout: { kind: 'standard' },
		},
		media: new Map(),
		preheader: '',
		subject,
	};
	const result = await compileMail(source, DEFAULT_BRAND, ORIGIN);
	if (!result.ok) throw new Error('compile failed');
	return result.mail;
}

/**
 * Whether the content with one file of a size is too large for Graph.
 *
 * @param content The content.
 * @param size The file's size.
 * @returns True when too large.
 */
function tooLargeWith(content: ProbeContent, size: number): boolean {
	return contentTooLargeForGraph(
		GRAPH_SENDER,
		content,
		[{ name: 'a.pdf', size, type: 'application/pdf' }],
		null,
		NOW,
	);
}

/** The bisection stops at this width: well below the gap between a plain and an escaped note. */
const SEARCH_GRANULARITY = 1024;

/**
 * A file size at which a content still fits a Graph request, within `SEARCH_GRANULARITY` of the
 * largest such size, by bisection. A file of the request limit itself never fits: base64 alone
 * inflates it by a third.
 *
 * @param content The content.
 * @returns The size in bytes.
 */
function largestFittingSize(content: ProbeContent): number {
	let low = 0;
	let high = GRAPH_REQUEST_LIMIT_BYTES;
	while (high - low > SEARCH_GRANULARITY) {
		const mid = Math.ceil((low + high) / 2);
		const tooLarge = tooLargeWith(content, mid);
		high = tooLarge ? mid - 1 : high;
		low = tooLarge ? low : mid;
	}
	return low;
}

describe(filledWithValues, () => {
	it('fills a value as given and escapes it in the HTML', async () => {
		const mail = await compiled('Hallo {{contact.firstName}}', ['contact.firstName'], 'Tag ');
		const content = filledWithValues(mail, new Map([['contact.firstName', 'A "B"']]));

		expect(content.subject).toBe('Hallo A "B"');
		expect(content.text).toContain('A "B"');
		expect(content.html).toContain('A &quot;B&quot;');
	});

	it('fills a missing required value with its stand-in', async () => {
		const mail = await compiled('Hallo {{contact.firstName}}', [], 'Tag ');
		const content = filledWithValues(mail, new Map());

		expect(content.subject).toBe(`Hallo ${'"'.repeat(100)}`);
	});

	it('leaves an optional section without a value out', async () => {
		const withNote = await compiled('Beleg', ['invoice.note']);
		const content = filledWithValues(withNote, new Map());

		expect(content.html).not.toContain('"'.repeat(10));
		expect(content.html).not.toContain('&quot;');
		expect(content.text).not.toContain('"');
	});
});

describe(contentTooLargeForGraph, () => {
	it('tips over the limit with the escaped note that fits as a plain one', () => {
		const plain: ProbeContent = {
			html: `<p>${'x'.repeat(1000)}</p>`,
			subject: 'RE-1',
			text: 'x'.repeat(1000),
		};
		const escaped: ProbeContent = {
			html: `<p>${'&quot;'.repeat(1000)}</p>`,
			subject: 'RE-1',
			text: '"'.repeat(1000),
		};
		const fitting = largestFittingSize(plain);

		expect(tooLargeWith(plain, fitting)).toBe(false);
		expect(tooLargeWith(escaped, fitting)).toBe(true);
	});

	it('is false for a sender that is not Graph', () => {
		const content: ProbeContent = { html: '', subject: '', text: '' };
		const resend = { ...GRAPH_SENDER, provider: 'resend' } as const;

		expect(
			contentTooLargeForGraph(
				resend,
				content,
				[{ name: 'a.pdf', size: 1e9, type: 'application/pdf' }],
				null,
				NOW,
			),
		).toBe(false);
	});
});
