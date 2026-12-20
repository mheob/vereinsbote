import type {
	Inline,
	Paragraph,
	PrivacyDocument,
	PrivacyProfile,
	Section,
} from '@vereinsbote/privacy';
import { privacyDocuments } from '@vereinsbote/privacy';
import type { ReactNode } from 'react';
import { Fragment, useCallback, useId, useMemo } from 'react';
import { Button } from 'react-aria-components';

import { buttonClass } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import { formatCalendarDate } from '@/server/contacts/calendar';

/*
 * The privacy templates of `@vereinsbote/privacy` as React elements, for the privacy page and its
 * print. Every text, also a custom field's name, is a React text node, never markup. A gap is a
 * `<mark>` with its text as it is, marked by its border and background on screen and in print, and
 * named „Lücke:“ for screen readers. Table cells hyphenate, web addresses never: a hyphen the
 * browser inserts into an address could not be told from one of its own. A table takes the width
 * of the page, on the screen and on paper. The documents are block layout, so a print breaks their
 * pages the same in every browser.
 */

/** A gap: dashed border and background, on every line it wraps to and in print as well. */
const GAP_CLASS =
	'rounded-sm border border-dashed border-warning bg-highlight px-0.5 text-fg box-decoration-clone [print-color-adjust:exact]';

const CELL_CLASS = 'border border-line-strong p-2 text-left align-top hyphens-auto';

/** A web address in a text; `split` keeps it as a part of its own. */
const URL_PATTERN = /(?<url>https?:\/\/\S+)/u;
const URL_START = /^https?:\/\//u;

/**
 * Gives each item a React key from its content, numbered when the same content repeats. The
 * documents have no ids for their paragraphs, and their order never changes.
 *
 * @param items The items.
 * @returns Each item with its key.
 */
function keyed<T>(items: readonly T[]): readonly (readonly [string, T])[] {
	const seen = new Map<string, number>();
	return items.map((item) => {
		const content = JSON.stringify(item);
		const count = seen.get(content) ?? 0;
		seen.set(content, count + 1);
		return [`${content}#${count}`, item];
	});
}

/**
 * A text, every web address in it kept from hyphenation; it still wraps at any character.
 *
 * @param props The props.
 * @param props.text The text.
 * @returns The text.
 */
function TextRun({ text }: Readonly<{ text: string }>): ReactNode {
	const parts = text.split(URL_PATTERN).filter((part) => part !== '');
	return keyed(parts).map(([key, part]) =>
		URL_START.test(part) ? (
			<span className="hyphens-none" key={key}>
				{part}
			</span>
		) : (
			<Fragment key={key}>{part}</Fragment>
		),
	);
}

/**
 * A run of text and gaps.
 *
 * @param props The props.
 * @param props.locale The language of the document, for the label of a gap.
 * @param props.paragraph The text and gaps.
 * @returns The text with every gap marked.
 */
function Inlines({
	locale,
	paragraph,
}: Readonly<{ locale: Locale; paragraph: Paragraph }>): ReactNode {
	return keyed<Inline>(paragraph).map(([key, inline]) =>
		typeof inline === 'string' ? (
			<TextRun key={key} text={inline} />
		) : (
			<mark className={GAP_CLASS} key={key}>
				<span className="sr-only">{`${translate(locale, 'privacy.gap')} `}</span>
				<TextRun text={inline.gap} />
			</mark>
		),
	);
}

/**
 * A section of a document: its heading, paragraphs, list and table. It is no landmark; the heading
 * names the table.
 *
 * @param props The props.
 * @param props.locale The language of the document.
 * @param props.section The section.
 * @returns The section.
 */
function SectionView({
	locale,
	section,
}: Readonly<{ locale: Locale; section: Section }>): ReactNode {
	const headingId = useId();
	return (
		<div className="space-y-2">
			<h4 className="break-after-avoid font-semibold" id={headingId}>
				{section.heading}
			</h4>
			{keyed(section.paragraphs).map(([key, paragraph]) => (
				<p className="max-w-prose" key={key}>
					<Inlines locale={locale} paragraph={paragraph} />
				</p>
			))}
			{section.list === undefined ? null : (
				<ul className="max-w-prose list-disc space-y-1 pl-6">
					{keyed(section.list).map(([key, item]) => (
						<li key={key}>
							<Inlines locale={locale} paragraph={item} />
						</li>
					))}
				</ul>
			)}
			{section.table === undefined ? null : (
				<table aria-labelledby={headingId} className="w-full table-fixed border-collapse text-sm">
					<thead>
						<tr>
							{keyed(section.table.columns).map(([key, column]) => (
								<th className={`${CELL_CLASS} bg-surface-muted`} key={key} scope="col">
									{column}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{keyed(section.table.rows).map(([rowKey, row]) => (
							<tr className="break-inside-avoid" key={rowKey}>
								{keyed(row).map(([key, cell]) => (
									<td className={CELL_CLASS} key={key}>
										<Inlines locale={locale} paragraph={cell} />
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			)}
		</div>
	);
}

/**
 * One privacy document: its title, the day its facts were checked, its intro and its sections.
 *
 * @param props The props.
 * @param props.document The document.
 * @param props.locale The language of the document.
 * @returns The document as an article.
 */
export function PrivacyDocumentView({
	document,
	locale,
}: Readonly<{ document: PrivacyDocument; locale: Locale }>): ReactNode {
	const titleId = useId();
	return (
		<article aria-labelledby={titleId} className="space-y-4 wrap-break-word">
			<div className="space-y-1">
				<h3 className="break-after-avoid text-lg font-bold" id={titleId}>
					{document.title}
				</h3>
				<p className="text-sm text-fg-muted">
					{translate(locale, 'privacy.asOf', {
						date: formatCalendarDate(document.asOf, locale),
					})}
				</p>
			</div>
			{keyed(document.intro).map(([key, paragraph]) => (
				<p className="max-w-prose" key={key}>
					<Inlines locale={locale} paragraph={paragraph} />
				</p>
			))}
			{keyed(document.sections).map(([key, section]) => (
				<SectionView key={key} locale={locale} section={section} />
			))}
		</article>
	);
}

/**
 * The privacy templates of the instance below the retention periods (design 10.3): the record of
 * processing, the processors and the known limits, in the language of the profile's labels, with
 * a button that prints them, each on a card. The print shows the documents only, each from a new
 * page, light also in the dark theme (`styles.css`) and without the cards' frames.
 *
 * @param props The props.
 * @param props.locale The language of the documents; the profile's field labels are in it.
 * @param props.profile The instance's profile.
 * @returns The section with the documents.
 */
export function PrivacyTemplates({
	locale,
	profile,
}: Readonly<{ locale: Locale; profile: PrivacyProfile }>): ReactNode {
	const headingId = useId();
	const documents = useMemo(() => privacyDocuments(profile, locale), [locale, profile]);
	const print = useCallback(() => {
		globalThis.print();
	}, []);
	const printButton = useMemo(
		() => (
			<Button className={buttonClass('secondary')} onPress={print}>
				{translate(locale, 'privacy.print')}
			</Button>
		),
		[locale, print],
	);
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-6 print:block" lang={locale}>
			<div className="print:hidden">
				<Card as="div">
					<CardHeader
						actions={printButton}
						description={translate(locale, 'privacy.templatesIntro')}
						headingId={headingId}
						title={translate(locale, 'privacy.templatesTitle')}
					/>
				</Card>
			</div>
			<div className="flex flex-col gap-6 print:block">
				{documents.map((document) => (
					<div className="print:not-first:break-before-page" key={document.id}>
						<Card as="div">
							<div className="px-5 py-4 print:p-0">
								<PrivacyDocumentView document={document} locale={locale} />
							</div>
						</Card>
					</div>
				))}
			</div>
		</section>
	);
}
