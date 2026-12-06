/*
 * The starter "Gutschrift" (Design 9) for an occasion of credit notes, built like the starter
 * "Rechnung" (`invoice.ts`), with "Sie": the credit note's number, date and the amount
 * credited, the personal note, no due date. The texts are German, like the club's mails; they are
 * content, not interface text.
 */
import type { InlineNode } from '@/mail/blocks/text-doc';

import type { StarterTemplate } from './invitation';
import { documentStarter } from './invoice';

const text = (value: string): InlineNode => ({ text: value, type: 'text' });
const placeholder = (key: string): InlineNode => ({
	attrs: { fallback: null, key },
	type: 'placeholder',
});

/**
 * The starter "Gutschrift".
 *
 * @returns A new copy of the starter.
 */
function creditNoteStarter(): StarterTemplate {
	return documentStarter({
		content: [
			text('anbei erhalten Sie unsere Gutschrift '),
			placeholder('invoice.number'),
			text(' vom '),
			placeholder('invoice.date'),
			text('. Wir schreiben Ihnen '),
			placeholder('invoice.amount'),
			text(' gut.'),
		],
		id: 'credit-note',
		name: 'Gutschrift',
	});
}

export { creditNoteStarter };
