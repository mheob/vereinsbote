import { Clock } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { DashboardPart, LineList } from './dashboard-parts';

const HEADING = 'Letzter Lauf';
const BODY = 'vor 2 Minuten';
const LINES = [{ id: 'a', label: 'Unklare Einträge', value: '3' }];

describe(DashboardPart, () => {
	it('is a card with an h3 and the icon in its corner, hidden from screen readers', () => {
		const html = renderToStaticMarkup(
			<DashboardPart heading={HEADING} icon={Clock}>
				{BODY}
			</DashboardPart>,
		);

		expect(html).toMatch(/<h3[^>]*>Letzter Lauf<\/h3>/u);
		expect(html).toMatch(/<svg[^>]*aria-hidden="true"/u);
		expect(html).toContain(BODY);
		expect(html).not.toContain('lg:col-span-2');
	});

	it('takes both columns of the grid when it is wide', () => {
		expect(
			renderToStaticMarkup(
				<DashboardPart heading={HEADING} wide>
					{BODY}
				</DashboardPart>,
			),
		).toContain('lg:col-span-2');
	});
});

describe(LineList, () => {
	it('lists the labels as terms and the values as figures', () => {
		const html = renderToStaticMarkup(<LineList lines={LINES} />);

		expect(html).toMatch(/<dt[^>]*>Unklare Einträge<\/dt><dd[^>]*tabular-nums[^>]*>3<\/dd>/u);
	});
});
