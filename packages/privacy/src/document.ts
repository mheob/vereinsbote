/*
 * The structure of a privacy template, free of any markup: every renderer (the app's React page,
 * the website) turns it into its own output and highlights the gaps.
 */

/** Text, or a gap the club fills in itself; `gap` says what belongs there. */
type Inline = Readonly<{ gap: string }> | string;

/** A paragraph, or a list item or table cell: a run of text and gaps. */
type Paragraph = readonly Inline[];

/** A section with a heading, its paragraphs, then an optional list and an optional table. */
interface Section {
	readonly heading: string;
	readonly paragraphs: readonly Paragraph[];
	readonly list?: readonly Paragraph[];
	/** Each row holds one cell per column. */
	readonly table?: Readonly<{
		columns: readonly string[];
		rows: readonly (readonly Paragraph[])[];
	}>;
}

type PrivacyDocumentId = 'knownLimits' | 'processors' | 'recordOfProcessing';

interface PrivacyDocument {
	readonly id: PrivacyDocumentId;
	readonly title: string;
	/** The day the template's facts were checked, `YYYY-MM-DD`. */
	readonly asOf: string;
	readonly intro: readonly Paragraph[];
	readonly sections: readonly Section[];
}

/**
 * Marks what the club fills in itself.
 *
 * @param text What belongs there.
 * @returns The gap.
 */
function gap(text: string): Inline {
	return { gap: text };
}

export { gap };
export type { Inline, Paragraph, PrivacyDocument, PrivacyDocumentId, Section };
