/*
 * How the notice mails of the date rules (the Sunday preview, the address warnings) name a member
 * (Design 9.5, ruling R27): by the person's name, else the organization, else the member number
 * with a label in the recipient's language („Mitglied 123“), never by the address, which the
 * display name of the pages falls back to. The pages keep `displayName`. Pure.
 */
import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import type { NameParts } from '@/server/contacts/display-name';
import { personName } from '@/server/contacts/display-name';

/** What a notice mail names a member by: a name (the person's or the organization), else its number. */
type NoticeName = Readonly<{ name: string }> | Readonly<{ memberNumber: string }>;

/**
 * What a notice mail names a member by.
 *
 * @param parts The member's name parts; its address is never used.
 * @returns The person's name, else the organization, else the member number.
 */
function noticeNameOf(
	parts: Readonly<Pick<NameParts, 'firstName' | 'lastName' | 'memberNumber' | 'organization'>>,
): NoticeName {
	const person = personName({ ...parts, customerNumber: null, email: null });
	if (person !== null) return { name: person };
	if (parts.organization !== null && parts.organization !== '') return { name: parts.organization };
	return { memberNumber: parts.memberNumber ?? '' };
}

/**
 * The name of a member in a notice mail, in the recipient's language.
 *
 * @param locale The language.
 * @param noticeName What the mail names the member by.
 * @returns The name, or „Mitglied 123“.
 */
function noticeNameText(locale: Locale, noticeName: NoticeName): string {
	return 'name' in noticeName
		? noticeName.name
		: translate(locale, 'mail.system.memberByNumber', { number: noticeName.memberNumber });
}

export { noticeNameOf, noticeNameText };
export type { NoticeName };
