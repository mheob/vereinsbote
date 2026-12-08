import { describe, expect, it } from 'vite-plus/test';

import type { Block } from '@/mail/blocks/block-schema';
import { collectMediaIds, collectPlaceholderRefs } from '@/mail/blocks/block-schema';
import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import { BUILTIN_PLACEHOLDERS } from '@/mail/placeholders/registry';
import { DEFAULT_SALUTATIONS } from '@/mail/placeholders/salutation';
import { compileMail } from '@/mail/render/compile';
import { mailSourceOf } from '@/mail/templates/mail-source';
import type { TemplateBody, TemplateInput } from '@/mail/templates/template-schema';
import { templateInputSchema } from '@/mail/templates/template-schema';
import { templatePlaceholders } from '@/server/templates/allowed-placeholders';
import { checkTemplateForSave } from '@/server/templates/testing';

import type { StarterId } from './starters';
import { emptyTemplate, STARTER_IDS, starterTemplate } from './starters';

/** What every area allows: base fields, brand values and the salutation, no protected field. */
const ANY_AREA = templatePlaceholders({ member: new Set(), partner: new Set() }, []);
/** The keys a starter may use: the salutation, brand values and base fields of contacts. */
const STARTER_KEYS: ReadonlySet<string> = new Set(
	BUILTIN_PLACEHOLDERS.filter(({ base, group }) => base && group !== 'layout').map(
		({ key }) => key,
	),
);

/**
 * A starter as a template with its default name and subject.
 *
 * @param id The starter.
 * @returns The template input.
 */
function asTemplate(id: StarterId): TemplateInput {
	const { defaultName, defaultSubject, ...rest } = starterTemplate(id);
	return { ...rest, name: defaultName, subject: defaultSubject };
}

/**
 * The blocks of a body.
 *
 * @param body The body.
 * @returns Its blocks; none for HTML.
 */
function blocksOf(body: TemplateBody): readonly Block[] {
	return body.kind === 'blocks' ? body.blocks : [];
}

describe(starterTemplate, () => {
	it.each(STARTER_IDS)('makes %s pass the save checks in every area', (id) => {
		const input = asTemplate(id);

		expect(templateInputSchema.safeParse(input).success).toBe(true);
		expect(checkTemplateForSave(input, ANY_AREA, new Set())).toStrictEqual([]);
	});

	it.each(STARTER_IDS)('uses base fields, brand values and the salutation only in %s', (id) => {
		const blocks = blocksOf(starterTemplate(id).body);
		const keys = collectPlaceholderRefs(blocks).map(({ key }) => key);

		expect(keys.filter((key) => !STARTER_KEYS.has(key))).toStrictEqual([]);
		expect(collectMediaIds(blocks)).toStrictEqual([]);
	});

	it('builds the invitation of the design: heading, salutation, text, spacer and greeting', () => {
		const starter = starterTemplate('invitation');
		const blocks = blocksOf(starter.body);

		expect(starter).toMatchObject({
			body: { kind: 'blocks', layout: { kind: 'standard' } },
			defaultName: 'Einladung',
			defaultSubject: 'Einladung zu {{event.title}}',
			preheader: '',
			salutationForm: 'du',
		});
		expect(blocks.map(({ type }) => type)).toStrictEqual([
			'heading',
			'placeholderLine',
			'text',
			'spacer',
			'text',
		]);
		expect(blocks[1]).toMatchObject({ ref: { fallback: null, key: 'salutation' }, suffix: ',' });
		expect(collectPlaceholderRefs(blocks).map(({ key }) => key)).toStrictEqual([
			'event.title',
			'salutation',
			'event.title',
			'event.start',
			'event.location',
			'brand.name',
		]);
		expect(JSON.stringify(blocks)).not.toMatch(/\[[A-ZÄÖÜ][a-zäöüß]+\]/u);
	});

	it.each(['birthday', 'anniversary'] as const)(
		'makes %s greet with the salutation and name the years, addressing with "du"',
		(id) => {
			const starter = starterTemplate(id);
			const keys = collectPlaceholderRefs(blocksOf(starter.body)).map(({ key }) => key);

			expect(keys).toStrictEqual(
				expect.arrayContaining(['salutation', 'occasion.years', 'brand.name']),
			);
			expect(starter.salutationForm).toBe('du');
			expect(starter.defaultSubject).toContain('{{occasion.years}}');
			expect(checkTemplateForSave(asTemplate(id), ANY_AREA, new Set())).toStrictEqual([]);
		},
	);

	it.each([
		[
			'invoice',
			'Rechnung',
			['invoice.number', 'invoice.date', 'invoice.amount', 'invoice.dueDate'],
		],
		['creditNote', 'Gutschrift', ['invoice.number', 'invoice.date', 'invoice.amount']],
	] as const)(
		'builds %s: heading, salutation, text, the note alone, spacer and greeting',
		(id, name, textKeys) => {
			const starter = starterTemplate(id);
			const blocks = blocksOf(starter.body);

			expect(starter).toMatchObject({
				body: { kind: 'blocks', layout: { kind: 'standard' } },
				defaultName: name,
				defaultSubject: `${name} {{invoice.number}}`,
				preheader: '',
				salutationForm: 'sie',
			});
			expect(blocks.map(({ type }) => type)).toStrictEqual([
				'heading',
				'placeholderLine',
				'text',
				'text',
				'spacer',
				'text',
			]);
			expect(collectPlaceholderRefs(blocks.slice(2, 3))).toStrictEqual(
				textKeys.map((key) => ({ fallback: null, key })),
			);
			expect(blocks[3]).toMatchObject({
				doc: {
					content: [
						{
							content: [{ attrs: { fallback: null, key: 'invoice.note' }, type: 'placeholder' }],
							type: 'paragraph',
						},
					],
				},
			});
			expect(collectPlaceholderRefs(blocks).map(({ key }) => key)).toStrictEqual(
				expect.arrayContaining(['salutation', 'brand.name']),
			);
		},
	);

	it.each([
		['invoice', 'anbei erhalten Sie unsere Rechnung', 'Bitte überweisen Sie den Betrag bis zum'],
		['creditNote', 'anbei erhalten Sie unsere Gutschrift', 'Wir schreiben Ihnen'],
	] as const)('addresses the partners of %s formally, with "Sie"', (id, opening, request) => {
		const starter = starterTemplate(id);
		const words = JSON.stringify(blocksOf(starter.body));

		expect(starter.salutationTexts).toStrictEqual(DEFAULT_SALUTATIONS.sie);
		expect(words).toContain(opening);
		expect(words).toContain(request);
		expect(words).not.toMatch(/ (?:ihr|euch|erhaltet|überweist)[ .,]/u);
	});

	it.each(['invitation', 'birthday', 'anniversary'] as const)('keeps "du" in %s', (id) => {
		expect(starterTemplate(id)).toMatchObject({
			salutationForm: 'du',
			salutationTexts: DEFAULT_SALUTATIONS.du,
		});
	});

	it('names no due date in the credit note', () => {
		const keys = collectPlaceholderRefs(blocksOf(starterTemplate('creditNote').body)).map(
			({ key }) => key,
		);

		expect(keys).not.toContain('invoice.dueDate');
	});

	it.each(['invoice', 'creditNote'] as const)(
		'compiles %s without the unsubscribe link',
		async (id) => {
			const source = mailSourceOf(asTemplate(id), [], new Map());
			const result = await compileMail(source, DEFAULT_BRAND, 'https://verein.example.org', 'de', {
				unsubscribe: false,
			});

			expect(result.ok).toBe(true);
		},
	);

	it('gives every caller its own copy', () => {
		expect(starterTemplate('invitation')).not.toBe(starterTemplate('invitation'));
		expect(starterTemplate('invitation')).toStrictEqual(starterTemplate('invitation'));
	});
});

describe(emptyTemplate, () => {
	it('has no blocks, uses the standard layout and passes the save checks', () => {
		const empty = emptyTemplate({ name: 'Rundbrief', subject: 'Neues vom Verein' });

		expect(empty).toMatchObject({
			body: { blocks: [], kind: 'blocks', layout: { kind: 'standard' } },
			name: 'Rundbrief',
			preheader: '',
			salutationForm: 'du',
			subject: 'Neues vom Verein',
		});
		expect(templateInputSchema.safeParse(empty).success).toBe(true);
		expect(checkTemplateForSave(empty, ANY_AREA, new Set())).toStrictEqual([]);
	});

	it('gives every call its own salutation texts', () => {
		const names = { name: 'A', subject: 'B' };

		expect(emptyTemplate(names).salutationTexts).not.toBe(emptyTemplate(names).salutationTexts);
	});
});
