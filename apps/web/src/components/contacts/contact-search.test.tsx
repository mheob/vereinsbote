import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';

import { ContactSearch } from './contact-search';

const GROUPS = ['Aktiv'];

/** Takes no search: the test only renders the form. */
function ignoreSearch(): void {
	// Nothing to do.
}

describe(ContactSearch, () => {
	it('lets the keyboard reach every filter before „Suchen“', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="de">
				<ContactSearch
					canFilterExit
					choices={GROUPS}
					isPending={false}
					kind="member"
					onSearch={ignoreSearch}
				/>
			</LocaleProvider>,
		);

		expect(html.indexOf('>Gesperrt<')).toBeGreaterThan(html.indexOf('>Austritt<'));
		expect(html.indexOf('>Suchen<')).toBeGreaterThan(html.indexOf('>Gesperrt<'));
	});
});
