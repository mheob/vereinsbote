import type { PrivacyDocument } from '@vereinsbote/privacy';
import { GENERIC_PROFILE } from '@vereinsbote/privacy';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { PrivacyDocumentView, PrivacyTemplates } from './privacy-document';

/** A document with every part: intro, paragraphs, a list, a table, gaps and markup as text. */
const DOCUMENT: PrivacyDocument = {
	asOf: '2026-12-12',
	id: 'recordOfProcessing',
	intro: [['Keine Rechtsberatung. ', { gap: 'Verantwortlichen eintragen' }, ' Ende.']],
	sections: [
		{
			heading: 'Datenkategorien',
			list: [['Stammdaten: Vorname, <script>alert(1)</script>'], ['Gruppen']],
			paragraphs: [['Ein Absatz.']],
		},
		{
			heading: 'Dienste & Anbieter',
			paragraphs: [],
			table: {
				columns: ['Anbieter', 'Ort', 'Vertrag'],
				rows: [
					[
						['Neon'],
						['Frankfurt; ', { gap: 'Region eintragen' }],
						['Vertrag: https://www.example.org/legal/data-processing-addendum (Stand 2026)'],
					],
				],
			},
		},
	],
	title: 'Verarbeitungsverzeichnis',
};

describe(PrivacyDocumentView, () => {
	it('renders the title with its date, then the sections with their headings', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		expect(html).toMatch(/<h3[^>]*>Verarbeitungsverzeichnis<\/h3>/u);
		expect(html).toContain('Stand: 12.12.2026');
		expect(html).toMatch(/<h4[^>]*>Datenkategorien<\/h4>/u);
		expect(html).toMatch(/<h4[^>]*>Dienste &amp; Anbieter<\/h4>/u);
	});

	it('renders the paragraphs, the list and the table with column headers', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		expect(html).toMatch(/<p[^>]*>Ein Absatz\.<\/p>/u);
		expect(html).toMatch(/<li[^>]*>Gruppen<\/li>/u);
		expect(html).toMatch(/<th[^>]*scope="col"[^>]*>Anbieter<\/th>/u);
		expect(html).toMatch(/<td[^>]*>Neon<\/td>/u);
	});

	it('labels the table by its section heading', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		const heading = /<h4[^>]*id="(?<id>[^"]+)"[^>]*>Dienste &amp; Anbieter<\/h4>/u.exec(html);
		const table = /<table[^>]*>/u.exec(html);

		expect(table?.[0]).toContain(`aria-labelledby="${String(heading?.groups?.id)}"`);
	});

	it('puts the table into a scroll box that the keyboard reaches, named by the heading', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		const heading = /<h4[^>]*id="(?<id>[^"]+)"[^>]*>Dienste &amp; Anbieter<\/h4>/u.exec(html);
		const box = /<section(?<attributes>[^>]*)><table/u.exec(html)?.groups?.attributes;

		expect(box).toContain('tabindex="0"');
		expect(box).toContain(`aria-labelledby="${String(heading?.groups?.id)}"`);
		expect(box).toContain('overflow-x-auto');
	});

	it('names no section of a document as a landmark, only the scroll box of a table', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		expect(html.match(/<section/gu)).toHaveLength(1);
		expect(html).toMatch(/<section[^>]*><table/u);
	});

	it('never hyphenates an address of a web page', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		expect(html).toContain(
			'Vertrag: <span class="hyphens-none">https://www.example.org/legal/data-processing-addendum</span> (Stand 2026)',
		);
	});

	it('marks every gap with its text as it is and a label for screen readers', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		expect(html).toMatch(
			/Keine Rechtsberatung\. <mark[^>]*><span class="sr-only">Lücke: <\/span>Verantwortlichen eintragen<\/mark> Ende\./u,
		);
		expect(html).toMatch(
			/<td[^>]*>Frankfurt; <mark[^>]*><span class="sr-only">Lücke: <\/span>Region eintragen<\/mark><\/td>/u,
		);
		expect(html).not.toContain('bitte ergänzen');
	});

	it('writes every text as text, never as markup', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="de" />);

		expect(html).toContain('Vorname, &lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html).not.toContain('<script');
	});

	it('writes its own labels in the language of the document', () => {
		const html = renderToStaticMarkup(<PrivacyDocumentView document={DOCUMENT} locale="en" />);

		expect(html).toContain('As of Dec 12, 2026');
		expect(html).toContain('<span class="sr-only">Gap: </span>Region eintragen');
	});
});

describe(PrivacyTemplates, () => {
	it('shows the three documents of the profile in its language, with the print button', () => {
		const html = renderToStaticMarkup(<PrivacyTemplates locale="de" profile={GENERIC_PROFILE} />);

		expect(html).toMatch(/<section[^>]*lang="de"/u);
		expect(html).toMatch(/<h2[^>]*>Vorlagen zur Dokumentation<\/h2>/u);
		expect(html.match(/<h3[^>]*>/gu)).toHaveLength(3);
		expect(html).toContain('Auftragsverarbeiter (Art. 28 DSGVO)');
		expect(html).toMatch(/<button[^>]*>Vorlagen drucken<\/button>/u);
	});

	it('shows the English documents in English', () => {
		const html = renderToStaticMarkup(<PrivacyTemplates locale="en" profile={GENERIC_PROFILE} />);

		expect(html).toMatch(/<section[^>]*lang="en"/u);
		expect(html).toContain('Processors (Art. 28 GDPR)');
		expect(html).toMatch(/<button[^>]*>Print the templates<\/button>/u);
	});
});
