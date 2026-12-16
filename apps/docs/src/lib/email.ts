/**
 * The contact address of the operator, as the imprint and the privacy policy show it. It lives
 * here only; the pages use `<EmailLink />`, which never writes it in the clear.
 */
const CONTACT_ADDRESS = 'vereinsbote@alex-boehm.dev';

/**
 * Writes every character as a numeric character reference (`&#97;`). A browser reads the text back
 * as it was; a scraper that looks for `name@host` in the HTML finds nothing.
 * @param text The text to encode.
 * @returns The text, character by character as references.
 */
export function encodeAsEntities(text: string): string {
	return Array.from(text, (character) => `&#${character.codePointAt(0)};`).join('');
}

/**
 * A `mailto:` link whose address is written as character references, in the target and in the
 * text. It needs no script (the policy of the website allows none), can be selected and copied, and
 * a screen reader reads the address as any other link text.
 * @param address The e-mail address.
 * @returns The HTML of the link, for `set:html`.
 */
export function mailtoLinkHtml(address: string): string {
	const encoded = encodeAsEntities(address);
	return `<a href="mailto:${encoded}">${encoded}</a>`;
}

export { CONTACT_ADDRESS };
