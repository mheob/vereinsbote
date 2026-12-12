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

import { secondaryButtonClass } from '@/components/styles';
import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import { formatCalendarDate } from '@/server/contacts/calendar';

/*
 * The privacy templates of `@vereinsbote/privacy` as React elements, for the privacy page and its
 * print. Every text, also a custom field's name, is a React text node, never markup. A gap is a
 * `<mark>` with its text as it is, marked by its border and background on screen and in print, and
 * named „Lücke:“ for screen readers.
 */

/** A gap: dashed border and background, on every line it wraps to and in print as well. */
const GAP_CLASS =
	'rounded-sm border border-dashed border-amber-800 bg-yellow-200 px-0.5 text-gray-900 box-decoration-clone [print-color-adjust:exact]';

const CELL_CLASS = 'border border-gray-600 p-2 text-left align-top wrap-break-word hyphens-auto';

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
			<Fragment key={key}>{inline}</Fragment>
		) : (
			<mark className={GAP_CLASS} key={key}>
				<span className="sr-only">{`${translate(locale, 'privacy.gap')} `}</span>
				{inline.gap}
			</mark>
		),
	);
}

/**
 * A section of a document: its heading, paragraphs, list and table. The table is named by the
 * heading.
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
		<section aria-labelledby={headingId} className="flex flex-col gap-2">
			<h4 className="break-after-avoid text-lg font-semibold" id={headingId}>
				{section.heading}
			</h4>
			{keyed(section.paragraphs).map(([key, paragraph]) => (
				<p key={key}>
					<Inlines locale={locale} paragraph={paragraph} />
				</p>
			))}
			{section.list === undefined ? null : (
				<ul className="flex list-disc flex-col gap-1 pl-6">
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
								<th className={`${CELL_CLASS} bg-gray-100`} key={key} scope="col">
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
		</section>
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
		<article aria-labelledby={titleId} className="flex flex-col gap-4">
			<div className="flex flex-col gap-1">
				<h3 className="break-after-avoid text-xl font-bold" id={titleId}>
					{document.title}
				</h3>
				<p className="text-sm text-gray-700">
					{translate(locale, 'privacy.asOf', {
						date: formatCalendarDate(document.asOf, locale),
					})}
				</p>
			</div>
			{keyed(document.intro).map(([key, paragraph]) => (
				<p key={key}>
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
 * a button that prints them. The print shows the documents only, each from a new page.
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
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-8" lang={locale}>
			<div className="flex max-w-3xl flex-col items-start gap-2 print:hidden">
				<h2 className="text-xl font-bold" id={headingId}>
					{translate(locale, 'privacy.templatesTitle')}
				</h2>
				<p>{translate(locale, 'privacy.templatesIntro')}</p>
				<Button className={secondaryButtonClass} onPress={print}>
					{translate(locale, 'privacy.print')}
				</Button>
			</div>
			<div className="flex flex-col gap-12 print:gap-0">
				{documents.map((document) => (
					<div className="print:not-first:break-before-page" key={document.id}>
						<PrivacyDocumentView document={document} locale={locale} />
					</div>
				))}
			</div>
		</section>
	);
}
