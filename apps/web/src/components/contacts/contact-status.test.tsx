import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';

import { ContactStatus } from './contact-status';

/**
 * The markup of a contact's status.
 *
 * @param state Whether the contact is suppressed and whether its address is marked invalid.
 * @param state.invalidEmail Whether the address is marked invalid.
 * @param state.suppressed Whether the contact is suppressed.
 * @returns The markup.
 */
function statusOf(state: Readonly<{ invalidEmail: boolean; suppressed: boolean }>): string {
	return renderToStaticMarkup(
		<LocaleProvider locale="de">
			<ContactStatus invalidEmail={state.invalidEmail} suppressed={state.suppressed} />
		</LocaleProvider>,
	);
}

describe(ContactStatus, () => {
	it('shows a suppressed contact as a badge', () => {
		expect(statusOf({ invalidEmail: false, suppressed: true })).toMatch(
			/<span[^>]*rounded-full[^>]*>Gesperrt<\/span>/u,
		);
	});

	it('shows an invalid address as a warning badge', () => {
		expect(statusOf({ invalidEmail: true, suppressed: false })).toMatch(
			/<span[^>]*text-warning[^>]*>E-Mail ungültig<\/span>/u,
		);
	});

	it('shows both badges when both apply', () => {
		const html = statusOf({ invalidEmail: true, suppressed: true });

		expect(html).toContain('>Gesperrt<');
		expect(html).toContain('>E-Mail ungültig<');
	});

	it('shows nothing for a contact without a state', () => {
		expect(statusOf({ invalidEmail: false, suppressed: false })).toBe('');
	});
});
