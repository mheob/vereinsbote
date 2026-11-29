/*
 * The starter "Jubiläum" (Design 9, 10) for an automatic occasion: heading, salutation line, a short
 * text and a greeting with the club's name. It uses `{{occasion.years}}`. The texts are German,
 * like the club's mails; they are content, not interface text.
 */
import type { Block } from '@/mail/blocks/block-schema';
import type { InlineNode } from '@/mail/blocks/text-doc';
import { DEFAULT_SALUTATIONS } from '@/mail/placeholders/salutation';

import type { StarterTemplate } from './invitation';

const text = (value: string): InlineNode => ({ text: value, type: 'text' });
const placeholder = (key: string): InlineNode => ({
	attrs: { fallback: null, key },
	type: 'placeholder',
});

/**
 * The blocks of the starter.
 *
 * @returns New blocks.
 */
function anniversaryBlocks(): Block[] {
	return [
		{
			content: [placeholder('occasion.years'), text(' Jahre Mitglied')],
			id: 'anniversary-heading',
			level: 1,
			type: 'heading',
		},
		{
			id: 'anniversary-salutation',
			ref: { fallback: null, key: 'salutation' },
			suffix: ',',
			type: 'placeholderLine',
		},
		{
			doc: {
				content: [
					{
						content: [
							text('du bist seit '),
							placeholder('occasion.years'),
							text(
								' Jahren Mitglied bei uns. Dafür sagen wir von Herzen Danke und freuen uns auf die nächsten gemeinsamen Jahre.',
							),
						],
						type: 'paragraph',
					},
				],
				type: 'doc',
			},
			id: 'anniversary-text',
			type: 'text',
		},
		{ id: 'anniversary-spacer', size: 'medium', type: 'spacer' },
		{
			doc: {
				content: [
					{
						content: [text('Herzliche Grüße'), { type: 'hardBreak' }, placeholder('brand.name')],
						type: 'paragraph',
					},
				],
				type: 'doc',
			},
			id: 'anniversary-greeting',
			type: 'text',
		},
	];
}

/**
 * The starter "Jubiläum", addressing the recipients with "du".
 *
 * @returns A new copy of the starter.
 */
function anniversaryStarter(): StarterTemplate {
	return {
		body: { blocks: anniversaryBlocks(), kind: 'blocks', layout: { kind: 'standard' } },
		defaultName: 'Jubiläum',
		defaultSubject: '{{occasion.years}} Jahre Mitglied: Danke!',
		preheader: '',
		salutationForm: 'du',
		salutationTexts: { ...DEFAULT_SALUTATIONS.du },
	};
}

export { anniversaryStarter };
