/*
 * The content of the warnings of the date rules to the responsibles of an area (Design 9.4, 9.5),
 * in the recipient's language: an occasion that could not send the mails of a day, the days an
 * occasion missed with the number of members it concerns, and the members who got no mail because
 * of their address („bitte anders gratulieren“). Each has a button to the start page. Names appear
 * only in the last one, and no warning names a value of a member (years, dates of fields). Pure;
 * `day-warnings.ts` and `address-cases.ts` send them.
 */
import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import type { MessageKey } from '@/i18n/translate';
import { formatCalendarDate } from '@/server/contacts/calendar';
import type { SystemMail } from '@/server/mail/system-mailer';

import type { AddressCase, AddressCaseReason } from './address-cases';
import type { DayProblem } from './compile';
import { CATCH_UP_DAYS } from './limits';
import { noticeNameText } from './notice-name';
import type { NoticeName } from './notice-name';

/** The index of the last item, for `Array#at`. */
const LAST = -1;

/** The subject and the content of a warning. */
type WarningMail = Pick<SystemMail, 'content' | 'subject'>;

/** What every warning knows of its recipient and its area. */
interface WarningInput {
	readonly locale: Locale;
	/** The recipient's name; empty for the notice address. */
	readonly name: string;
	readonly areaName: string;
	/** The start page. */
	readonly link: string;
}

/** An occasion that could not send the mails of a day. */
interface ProblemWarningInput extends WarningInput {
	readonly occasionName: string;
	/** The day, `YYYY-MM-DD`. */
	readonly day: string;
	/** The code that blocked the day (`DayProblem`); an unknown one gets a general text. */
	readonly problem: string;
}

/** The days an occasion missed. */
interface MissedWarningInput extends WarningInput {
	readonly occasionName: string;
	/** The missed days, `YYYY-MM-DD`, oldest first; at least one. */
	readonly days: readonly string[];
	/**
	 * The members who got no mail, at least one; null when the area no longer sees the field of the
	 * rule.
	 */
	readonly members: number | null;
}

/** The members of an area who got no mail because of their address. */
interface AddressWarningInput extends WarningInput {
	/**
	 * The cases, in their order, each member by its notice name (ruling R27: never the address);
	 * null for a member that is gone.
	 */
	readonly cases: readonly Readonly<
		Pick<AddressCase, 'day' | 'occasionName' | 'reason'> & { noticeName: NoticeName | null }
	>[];
}

/** What each problem code says. */
const PROBLEM_KEYS: Readonly<Record<DayProblem, MessageKey>> = {
	compile: 'mail.system.dateProblem.reason.compile',
	field: 'mail.system.dateProblem.reason.field',
	missingBrand: 'mail.system.dateProblem.reason.missingBrand',
	senderNotReleased: 'mail.system.dateProblem.reason.senderNotReleased',
};

/** Why a member of „bitte anders gratulieren“ got no mail. */
const REASON_KEYS: Readonly<Record<AddressCaseReason, MessageKey>> = {
	bounced: 'mail.system.dateAddress.reason.bounced',
	invalidEmail: 'mail.system.dateAddress.reason.invalidEmail',
	noEmail: 'mail.system.dateAddress.reason.noEmail',
	rejected: 'mail.system.dateAddress.reason.rejected',
};

/**
 * Whether a code is a problem a day can be blocked for.
 *
 * @param code The code of the day.
 * @returns True for a known problem.
 */
function isDayProblem(code: string): code is DayProblem {
	return Object.hasOwn(PROBLEM_KEYS, code);
}

/**
 * The greeting of a warning: by name, or without one for the notice address.
 *
 * @param input The recipient.
 * @returns „Hallo Eva,“ or „Hallo,“.
 */
function greetingOf(input: Readonly<WarningInput>): string {
	return input.name === ''
		? translate(input.locale, 'mail.system.greetingWithoutName')
		: translate(input.locale, 'mail.system.greeting', { name: input.name });
}

/**
 * The warning that an occasion could not send the mails of a day, with the reason as text and
 * when the day is caught up.
 *
 * @param input The recipient, the area, the occasion, the day and the problem.
 * @returns The subject and the content.
 */
function problemWarningMail(input: Readonly<ProblemWarningInput>): WarningMail {
	const { locale, occasionName: occasion } = input;
	const reasonKey = isDayProblem(input.problem)
		? PROBLEM_KEYS[input.problem]
		: 'mail.system.dateProblem.reason.unknown';
	const text = translate(locale, 'mail.system.dateProblem.text', {
		area: input.areaName,
		day: formatCalendarDate(input.day, locale),
		occasion,
		reason: translate(locale, reasonKey),
	});
	return {
		content: {
			button: { label: translate(locale, 'mail.system.dateProblem.button'), url: input.link },
			heading: translate(locale, 'mail.system.dateProblem.heading'),
			paragraphs: [
				greetingOf(input),
				text,
				translate(locale, 'mail.system.dateProblem.retry', { days: CATCH_UP_DAYS }),
			],
		},
		subject: translate(locale, 'mail.system.dateProblem.subject', { occasion }),
	};
}

/**
 * What the missed warning says about the days: the one day, or their number, the first and the
 * last.
 *
 * @param input The warning.
 * @returns The paragraph.
 */
function missedDaysText(input: Readonly<MissedWarningInput>): string {
	const { days, locale } = input;
	const params = { area: input.areaName, occasion: input.occasionName };
	const first = days[0] ?? '';
	const last = days.at(LAST) ?? first;
	if (days.length === 1) {
		const day = formatCalendarDate(first, locale);
		return translate(locale, 'mail.system.dateMissed.textOne', { ...params, day });
	}
	return translate(locale, 'mail.system.dateMissed.text', {
		...params,
		days: days.length,
		from: formatCalendarDate(first, locale),
		to: formatCalendarDate(last, locale),
	});
}

/**
 * What the missed warning says about the members it concerns.
 *
 * @param locale The language.
 * @param members Their number, or null when the area no longer sees the field.
 * @returns The paragraph.
 */
function missedMembersText(locale: Locale, members: number | null): string {
	if (members === null) return translate(locale, 'mail.system.dateMissed.field');
	if (members === 1) return translate(locale, 'mail.system.dateMissed.membersOne');
	return translate(locale, 'mail.system.dateMissed.members', { members });
}

/**
 * The warning about the days an occasion missed: which days, how many members got no mail, and a
 * button to the start page, which shows them. No names.
 *
 * @param input The recipient, the area, the occasion, the days and the number of members.
 * @returns The subject and the content.
 */
function missedWarningMail(input: Readonly<MissedWarningInput>): WarningMail {
	const { locale } = input;
	return {
		content: {
			button: { label: translate(locale, 'mail.system.dateMissed.button'), url: input.link },
			heading: translate(locale, 'mail.system.dateMissed.heading'),
			paragraphs: [
				greetingOf(input),
				missedDaysText(input),
				missedMembersText(locale, input.members),
			],
		},
		subject: translate(locale, 'mail.system.dateMissed.subject', {
			occasion: input.occasionName,
		}),
	};
}

/**
 * The warning about the members who got no mail because of their address: a line per member with
 * the occasion, the day and the reason (Design 9.4). A member is named by its notice name, never by
 * its address (ruling R27). The years are no part of it.
 *
 * @param input The recipient, the area and the cases.
 * @returns The subject and the content.
 */
function addressWarningMail(input: Readonly<AddressWarningInput>): WarningMail {
	const { locale } = input;
	const area = input.areaName;
	const lines = input.cases.map((one) =>
		translate(locale, 'mail.system.dateAddress.line', {
			day: formatCalendarDate(one.day, locale),
			name:
				one.noticeName === null
					? translate(locale, 'mail.system.dateAddress.contactGone')
					: noticeNameText(locale, one.noticeName),
			occasion: one.occasionName,
			reason: translate(locale, REASON_KEYS[one.reason]),
		}),
	);
	return {
		content: {
			button: { label: translate(locale, 'mail.system.dateAddress.button'), url: input.link },
			heading: translate(locale, 'mail.system.dateAddress.heading'),
			paragraphs: [
				greetingOf(input),
				translate(locale, 'mail.system.dateAddress.intro', { area }),
				lines.join('\n'),
			],
		},
		subject: translate(locale, 'mail.system.dateAddress.subject', { area }),
	};
}

export { addressWarningMail, missedWarningMail, problemWarningMail };
export type { AddressWarningInput, MissedWarningInput, ProblemWarningInput };
