/*
 * The content of the Sunday preview of the date rules (Design 9.3), in the recipient's language:
 * the coming mails of the week by day (stopped ones marked), a paragraph „Bitte anders
 * gratulieren“ with the reasons, the occasions whose field the area no longer sees by name
 * instead of their mails (ruling R25), the hint about old member data and a button to the start
 * page. A member is named by its notice name, never by its address (ruling R27). Pure;
 * `preview-mail.ts` sends it.
 */

import type { Locale } from '@/i18n/locale';
import { intlLocale } from '@/i18n/locale';
import type { MessageKey } from '@/i18n/translate';
import { translate } from '@/i18n/translate';
import { formatCalendarDate } from '@/server/contacts/calendar';
import type { SystemMail } from '@/server/mail/system-mailer';

import type { AddressReason } from './address-cases';
import { noticeNameText } from './notice-name';
import { addDays } from './rule';
import type { UpcomingDetail, UpcomingRange, UpcomingState } from './upcoming';

/** What the preview mail shows of a coming mail: the member by its notice name (ruling R27). */
type PreviewItem = Pick<
	UpcomingDetail,
	'day' | 'noticeName' | 'occasionName' | 'reason' | 'state' | 'years'
>;

/** What a preview mail says, to one recipient. */
interface PreviewInput {
	readonly locale: Locale;
	/** The recipient's name; empty for the notice address. */
	readonly name: string;
	readonly areaName: string;
	/** Monday to Sunday. */
	readonly week: UpcomingRange;
	/**
	 * The coming mails of the week by day, occasion and name, as `upcomingDetails` gives them, of
	 * the occasions whose field the area sees.
	 */
	readonly mails: readonly PreviewItem[];
	/** The names of the occasions whose field the area no longer sees (ruling R25), by name. */
	readonly hidden: readonly string[];
	/** Whether the last member import is older than the configured weeks. */
	readonly stale: boolean;
	/** The start page. */
	readonly link: string;
}

/** The mark of a listed mail that is not simply coming. */
const MARK_KEYS: Readonly<Record<Exclude<UpcomingState, 'coming' | 'noAddress'>, MessageKey>> = {
	notSent: 'mail.system.datePreview.mark.notSent',
	sent: 'mail.system.datePreview.mark.sent',
	stopped: 'mail.system.datePreview.mark.stopped',
};

/** Why a member of „bitte anders gratulieren“ gets no mail. */
const REASON_KEYS: Readonly<Record<AddressReason, MessageKey>> = {
	invalidEmail: 'mail.system.datePreview.reason.invalidEmail',
	noEmail: 'mail.system.datePreview.reason.noEmail',
	rejected: 'mail.system.datePreview.reason.rejected',
};

/**
 * The years of a mail as text.
 *
 * @param locale The language.
 * @param years The years.
 * @returns „40 Jahre“, „1 Jahr“.
 */
function yearsText(locale: Locale, years: number): string {
	return years === 1
		? translate(locale, 'mail.system.datePreview.yearsOne')
		: translate(locale, 'mail.system.datePreview.years', { years });
}

/**
 * The line of a listed mail: „Name – Anlass, 40 Jahre“, with its mark unless it is coming.
 *
 * @param locale The language.
 * @param item The mail.
 * @returns The line.
 */
function mailLine(locale: Locale, item: Readonly<PreviewItem>): string {
	const line = translate(locale, 'mail.system.datePreview.line', {
		name: noticeNameText(locale, item.noticeName),
		occasion: item.occasionName,
		years: yearsText(locale, item.years),
	});
	if (item.state === 'coming' || item.state === 'noAddress') return line;
	const mark = translate(locale, MARK_KEYS[item.state]);
	return translate(locale, 'mail.system.datePreview.lineMarked', { line, mark });
}

/**
 * A day with its weekday, in the recipient's language.
 *
 * @param locale The language.
 * @param day The day, `YYYY-MM-DD`.
 * @returns „Montag, 30. November 2026“.
 */
function fullDay(locale: Locale, day: string): string {
	return new Intl.DateTimeFormat(intlLocale(locale), {
		dateStyle: 'full',
		timeZone: 'UTC',
	}).format(new Date(`${day}T00:00:00Z`));
}

/**
 * One paragraph per day with mails: the day, then a line per mail.
 *
 * @param locale The language.
 * @param items The mails that are no case for „bitte anders gratulieren“, by day.
 * @returns The paragraphs, by day.
 */
function dayParagraphs(locale: Locale, items: readonly Readonly<PreviewItem>[]): string[] {
	const byDay = new Map<string, string[]>();
	for (const item of items) {
		const lines = byDay.get(item.day) ?? [];
		lines.push(mailLine(locale, item));
		byDay.set(item.day, lines);
	}
	return [...byDay].map(([day, lines]) => [fullDay(locale, day), ...lines].join('\n'));
}

/**
 * The paragraph „Bitte anders gratulieren“: who gets no mail on their day, and why.
 *
 * @param locale The language.
 * @param items The cases without address.
 * @returns The paragraph, or none without cases.
 */
function otherwiseParagraphs(locale: Locale, items: readonly Readonly<PreviewItem>[]): string[] {
	if (items.length === 0) return [];
	const lines = items.map((item) =>
		translate(locale, 'mail.system.datePreview.otherwiseLine', {
			day: formatCalendarDate(item.day, locale),
			name: noticeNameText(locale, item.noticeName),
			occasion: item.occasionName,
			reason: translate(locale, REASON_KEYS[item.reason ?? 'noEmail']),
			years: yearsText(locale, item.years),
		}),
	);
	return [[translate(locale, 'mail.system.datePreview.otherwise'), ...lines].join('\n')];
}

/**
 * The paragraph about the occasions whose field the area no longer sees (ruling R25): the preview
 * does not list their mails, and who can change that. Their names only, no member.
 *
 * @param locale The language.
 * @param hidden The names of the occasions.
 * @returns The paragraph, or none without such occasions.
 */
function hiddenParagraphs(locale: Locale, hidden: readonly string[]): string[] {
	if (hidden.length === 0) return [];
	const occasions = hidden.map((name) => translate(locale, 'occasions.quoted', { name }));
	return [translate(locale, 'mail.system.datePreview.hidden', { occasions: occasions.join(', ') })];
}

/**
 * The lead of the list: the mails that go out, that none goes out, or, while the preview cannot
 * list an occasion, that it lists none (ruling R25: never that none goes out).
 *
 * @param going The listed mails that are no case for „bitte anders gratulieren“.
 * @param hidden The occasions whose field the area no longer sees.
 * @returns The key of the lead.
 */
function leadKey(
	going: readonly unknown[],
	hidden: readonly string[],
): 'intro' | 'introNone' | 'introNoneListed' {
	if (going.length > 0) return 'intro';
	return hidden.length > 0 ? 'introNoneListed' : 'introNone';
}

/**
 * The paragraphs of the list: what it is about, the days, „bitte anders gratulieren“, and the
 * occasions whose mails it cannot list, without names of members and years.
 *
 * @param input The preview.
 * @returns The lead paragraph and the paragraphs of the list.
 */
function listParagraphs(input: Readonly<PreviewInput>): { lead: string; list: string[] } {
	const { areaName: area, hidden, locale, mails, week } = input;
	const going = mails.filter(({ state }) => state !== 'noAddress');
	const otherwise = mails.filter(({ state }) => state === 'noAddress');
	const range = {
		area,
		from: formatCalendarDate(week.from, locale),
		to: formatCalendarDate(addDays(week.from, week.days - 1), locale),
	};
	return {
		lead: translate(locale, `mail.system.datePreview.${leadKey(going, hidden)}`, range),
		list: [
			...dayParagraphs(locale, going),
			...otherwiseParagraphs(locale, otherwise),
			...hiddenParagraphs(locale, hidden),
		],
	};
}

/**
 * The Sunday preview of an area for one recipient: the heading, a greeting, the coming mails of
 * the week by day (stopped ones marked, „Name – Anlass, 40 Jahre“), a paragraph „Bitte anders
 * gratulieren“ with the reason, the occasions whose field the area no longer sees by name instead
 * of their mails (ruling R25), the hint about old member data, and a button to the start page.
 *
 * @param input The language, the recipient's name, the area, the week, its mails, the hidden
 *   occasions, whether the member data is old, and the start page.
 * @returns The subject and the content.
 */
function previewMail(input: Readonly<PreviewInput>): Pick<SystemMail, 'content' | 'subject'> {
	const { locale } = input;
	const greeting =
		input.name === ''
			? translate(locale, 'mail.system.greetingWithoutName')
			: translate(locale, 'mail.system.greeting', { name: input.name });
	const { lead, list } = listParagraphs(input);
	const stale = input.stale ? [translate(locale, 'mail.system.datePreview.stale')] : [];
	return {
		content: {
			button: { label: translate(locale, 'mail.system.datePreview.button'), url: input.link },
			heading: translate(locale, 'mail.system.datePreview.heading'),
			paragraphs: [greeting, lead, ...stale, ...list],
		},
		subject: translate(locale, 'mail.system.datePreview.subject', { area: input.areaName }),
	};
}

export { previewMail };
export type { PreviewInput, PreviewItem };
