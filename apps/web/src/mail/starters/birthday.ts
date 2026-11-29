/*
 * The starter "Geburtstag" (Design 9, 10) for an automatic occasion: heading, salutation line, a short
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
function birthdayBlocks(): Block[] {
	return [
		{
			content: [text('Alles Gute zum '), placeholder('occasion.years'), text('. Geburtstag')],
			id: 'birthday-heading',
			level: 1,
			type: 'heading',
		},
		{
			id: 'birthday-salutation',
			ref: { fallback: null, key: 'salutation' },
			suffix: ',',
			type: 'placeholderLine',
		},
		{
			doc: {
				content: [
					{
						content: [
							text('zu deinem '),
							placeholder('occasion.years'),
							text(
								'. Geburtstag wünschen wir dir alles Gute, Gesundheit und viele schöne Momente. Wir freuen uns, dass du bei uns dabei bist.',
							),
						],
						type: 'paragraph',
					},
				],
				type: 'doc',
			},
			id: 'birthday-text',
			type: 'text',
		},
		{ id: 'birthday-spacer', size: 'medium', type: 'spacer' },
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
			id: 'birthday-greeting',
			type: 'text',
		},
	];
}

/**
 * The starter "Geburtstag", addressing the recipients with "du".
 *
 * @returns A new copy of the starter.
 */
function birthdayStarter(): StarterTemplate {
	return {
		body: { blocks: birthdayBlocks(), kind: 'blocks', layout: { kind: 'standard' } },
		defaultName: 'Geburtstag',
		defaultSubject: 'Alles Gute zum {{occasion.years}}. Geburtstag',
		preheader: '',
		salutationForm: 'du',
		salutationTexts: { ...DEFAULT_SALUTATIONS.du },
	};
}

export { birthdayStarter };
