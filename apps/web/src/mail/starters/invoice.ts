/*
 * The starter "Rechnung" (Design 9) for an invoice occasion: heading, salutation line, a text with
 * the invoice's number, date, amount and due date, a paragraph of the personal note alone (left
 * out when the note is empty), a spacer and a greeting with the club's name, addressing the
 * partner with "Sie". The starter "Gutschrift" (`credit-note.ts`) is built the same way. No
 * unsubscribe link: an invoice occasion sends none. The texts are German, like the club's mails;
 * they are content, not interface text.
 */
import type { Block } from '@/mail/blocks/block-schema';
import type { InlineNode } from '@/mail/blocks/text-doc';
import { DEFAULT_SALUTATIONS } from '@/mail/placeholders/salutation';

import type { StarterTemplate } from './invitation';

/** What sets the starters of the two document types apart. */
interface DocumentText {
	/** The start of the block ids. */
	readonly id: string;
	/** The document's name, e.g. „Rechnung“; it begins the heading and the subject. */
	readonly name: string;
	/** The paragraph that names the document's values. */
	readonly content: readonly InlineNode[];
}

const text = (value: string): InlineNode => ({ text: value, type: 'text' });
const placeholder = (key: string): InlineNode => ({
	attrs: { fallback: null, key },
	type: 'placeholder',
});

/**
 * A text block of one paragraph.
 *
 * @param id The id of the block.
 * @param content The paragraph's content.
 * @returns The block.
 */
function paragraphBlock(id: string, content: readonly InlineNode[]): Block {
	return { doc: { content: [{ content, type: 'paragraph' }], type: 'doc' }, id, type: 'text' };
}

/**
 * The blocks of a document's starter.
 *
 * @param document What sets the document apart.
 * @returns New blocks.
 */
function documentBlocks(document: DocumentText): Block[] {
	const { content, id, name } = document;
	return [
		{
			content: [text(`${name} `), placeholder('invoice.number')],
			id: `${id}-heading`,
			level: 1,
			type: 'heading',
		},
		{
			id: `${id}-salutation`,
			ref: { fallback: null, key: 'salutation' },
			suffix: ',',
			type: 'placeholderLine',
		},
		paragraphBlock(`${id}-text`, content),
		paragraphBlock(`${id}-note`, [placeholder('invoice.note')]),
		{ id: `${id}-spacer`, size: 'medium', type: 'spacer' },
		paragraphBlock(`${id}-greeting`, [
			text('Viele Grüße'),
			{ type: 'hardBreak' },
			placeholder('brand.name'),
		]),
	];
}

/**
 * The starter of a document, addressing the recipients formally with "Sie": invoices go to
 * partners, mostly organizations, which get „Sehr geehrte Damen und Herren“ (ruling R14).
 *
 * @param document What sets the document apart.
 * @returns A new copy of the starter.
 */
function documentStarter(document: DocumentText): StarterTemplate {
	return {
		body: { blocks: documentBlocks(document), kind: 'blocks', layout: { kind: 'standard' } },
		defaultName: document.name,
		defaultSubject: `${document.name} {{invoice.number}}`,
		preheader: '',
		salutationForm: 'sie',
		salutationTexts: { ...DEFAULT_SALUTATIONS.sie },
	};
}

/**
 * The starter "Rechnung".
 *
 * @returns A new copy of the starter.
 */
function invoiceStarter(): StarterTemplate {
	return documentStarter({
		content: [
			text('anbei erhalten Sie unsere Rechnung '),
			placeholder('invoice.number'),
			text(' vom '),
			placeholder('invoice.date'),
			text(' über '),
			placeholder('invoice.amount'),
			text('. Bitte überweisen Sie den Betrag bis zum '),
			placeholder('invoice.dueDate'),
			text('.'),
		],
		id: 'invoice',
		name: 'Rechnung',
	});
}

export { documentStarter, invoiceStarter };
export type { DocumentText };
