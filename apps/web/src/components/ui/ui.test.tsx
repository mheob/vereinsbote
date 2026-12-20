import { readFile } from 'node:fs/promises';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';

import { APP_ICON_LINK, MARK_PATHS } from './app-icon';
import { AppMark, AppWordmark } from './app-logo';
import { Badge } from './badge';
import { buttonClass } from './button';
import { Card, CardBody, CardFooter, CardHeader } from './card';
import { Checkbox } from './checkbox';
import { EmptyState } from './empty-state';
import { Notice } from './notice';
import { Page, PageHeader } from './page';
import { Switch } from './switch';
import { Tooltip } from './tooltip';

const NEW = 'Neu';
const NEW_BUTTON = <button type="button">{NEW}</button>;
const CONTENT = 'Inhalt';
const SAVE = 'Speichern';
const LABEL = 'Ohne E-Mail';
const STATE = 'Gesperrt';
const TEXT = 'Nicht gespeichert';
const EMPTY = 'Keine Kontakte gefunden.';
const HEADING_REF = { current: null };

describe(PageHeader, () => {
	it('names the page in its only h1 and puts the actions after it', () => {
		const html = renderToStaticMarkup(
			<PageHeader actions={NEW_BUTTON} description="Alle Kontakte" title="Kontakte" />,
		);

		expect(html.match(/<h1/gu)).toHaveLength(1);
		expect(html).toMatch(/<h1[^>]*>Kontakte<\/h1>.*Alle Kontakte.*<button/u);
	});

	it('makes the heading focusable for a ref', () => {
		expect(renderToStaticMarkup(<PageHeader headingRef={HEADING_REF} title={CONTENT} />)).toMatch(
			/<h1[^>]*tabindex="-1"/u,
		);
	});

	it('moves the actions below the name when the row is too narrow for both', () => {
		expect(renderToStaticMarkup(<PageHeader actions={NEW_BUTTON} title={CONTENT} />)).toMatch(
			/<div class="[^"]*\bmin-w-48\b[^"]*"><h1/u,
		);
	});
});

describe(Page, () => {
	it('keeps the standard width', () => {
		expect(renderToStaticMarkup(<Page>{CONTENT}</Page>)).toContain('max-w-6xl');
	});

	it('takes the whole width when wide', () => {
		expect(renderToStaticMarkup(<Page width="wide">{CONTENT}</Page>)).not.toContain('max-w-6xl');
	});
});

describe(Card, () => {
	it('renders a section with a heading of the given level, a body and a footer', () => {
		const html = renderToStaticMarkup(
			<Card>
				<CardHeader description="Wer was sieht" headingLevel={3} title="Bereiche" />
				<CardBody>{CONTENT}</CardBody>
				<CardFooter>{SAVE}</CardFooter>
			</Card>,
		);

		expect(html).toMatch(/^<section/u);
		expect(html).toMatch(/<h3[^>]*>Bereiche<\/h3>/u);
		expect(html).toMatch(/Wer was sieht.*Inhalt.*Speichern/u);
	});

	it('gives the heading the id it is asked for', () => {
		expect(renderToStaticMarkup(<CardHeader headingId="invite" title={CONTENT} />)).toMatch(
			/<h2[^>]*id="invite"/u,
		);
	});

	it('makes the heading focusable by script for a ref', () => {
		expect(renderToStaticMarkup(<CardHeader headingRef={HEADING_REF} title={CONTENT} />)).toMatch(
			/<h2[^>]*tabindex="-1"/u,
		);
		expect(renderToStaticMarkup(<CardHeader title={CONTENT} />)).not.toMatch(/tabindex/u);
	});

	it('uses h2 by default', () => {
		expect(renderToStaticMarkup(<CardHeader title="Bereiche" />)).toMatch(
			/<h2[^>]*>Bereiche<\/h2>/u,
		);
	});

	it('takes its name from the heading it is given', () => {
		expect(renderToStaticMarkup(<Card labelledBy="invite">{CONTENT}</Card>)).toMatch(
			/<section[^>]*aria-labelledby="invite"/u,
		);
	});
});

describe(Switch, () => {
	it('is a switch named by its label and described by its description', () => {
		const html = renderToStaticMarkup(
			<Switch description="Für alle mit Zugriff" label="Hinweis zeigen" />,
		);

		expect(html).toContain('role="switch"');
		expect(html).toContain('Hinweis zeigen');
		expect(html).toMatch(
			/aria-describedby="(?:[^"]*\s)?(?<id>[^\s"]+)(?:\s[^"]*)?".*id="\k<id>"[^>]*>Für alle mit Zugriff/u,
		);
	});
});

describe(Checkbox, () => {
	it('is a checkbox named by its label', () => {
		const html = renderToStaticMarkup(<Checkbox>{LABEL}</Checkbox>);

		expect(html).toContain('type="checkbox"');
		expect(html).toContain('Ohne E-Mail');
	});

	it('describes itself and shows its error below box and label', () => {
		const html = renderToStaticMarkup(
			<Checkbox description={TEXT} errorMessage={STATE} isInvalid>
				{LABEL}
			</Checkbox>,
		);

		expect(html).toMatch(
			/aria-describedby="(?:[^"]*\s)?(?<id>[^\s"]+)(?:\s[^"]*)?".*id="\k<id>"[^>]*>Nicht gespeichert/u,
		);
		expect(html).toMatch(/<\/label>.*Gesperrt/u);
	});
});

describe(Badge, () => {
	it('colours the tone from the theme', () => {
		expect(renderToStaticMarkup(<Badge tone="danger">{STATE}</Badge>)).toMatch(
			/class="[^"]*bg-danger-soft[^"]*text-danger[^"]*"[^>]*>Gesperrt/u,
		);
	});
});

describe(Notice, () => {
	it('carries the role it is given', () => {
		const html = renderToStaticMarkup(
			<Notice role="alert" title="Fehler" tone="danger">
				{TEXT}
			</Notice>,
		);

		expect(html).toContain('role="alert"');
		expect(html).toMatch(/Fehler.*Nicht gespeichert/u);
	});

	it('has no role without one', () => {
		expect(renderToStaticMarkup(<Notice tone="info">{TEXT}</Notice>)).not.toContain('role=');
	});
});

describe(EmptyState, () => {
	it('shows its text', () => {
		expect(renderToStaticMarkup(<EmptyState>{EMPTY}</EmptyState>)).toContain(
			'Keine Kontakte gefunden.',
		);
	});
});

describe(buttonClass, () => {
	it('gives each variant its own colours', () => {
		expect(buttonClass('primary')).toContain('bg-brand');
		expect(buttonClass('danger')).toContain('bg-danger');
		expect(buttonClass('secondary')).toContain('border-line-strong');
		expect(buttonClass('icon')).toContain('size-9');
	});

	it('makes a small button for tables', () => {
		const classes = buttonClass('danger', 'sm').split(' ');

		expect(classes).toStrictEqual(
			expect.arrayContaining(['px-3', 'py-1.5', 'text-sm', 'whitespace-nowrap']),
		);
		expect(classes).not.toContain('px-4');
	});
});

describe(Tooltip, () => {
	it('renders its trigger and keeps the tip closed on the server', () => {
		const html = renderToStaticMarkup(
			<Tooltip label="Kontakte">
				<a href="/contacts">{CONTENT}</a>
			</Tooltip>,
		);

		expect(html).toContain('href="/contacts"');
		expect(html).not.toContain('role="tooltip"');
	});
});

describe(AppMark, () => {
	it('draws the stamp with VB in the theme colours only, hidden from screen readers', () => {
		const html = renderToStaticMarkup(<AppMark className="size-8" />);

		expect(html).toMatch(/^<svg[^>]*aria-hidden="true"[^>]*class="[^"]*\bsize-8\b/u);
		expect(html).toContain('viewBox="0 0 64 64"');
		expect(html).toContain('class="fill-brand"');
		expect(html).toContain('class="stroke-on-brand"');
		expect(html).not.toMatch(/#[\da-f]{3,6}\b/iu);

		for (const path of Object.values(MARK_PATHS)) expect(html).toContain(path);
	});
});

describe(AppWordmark, () => {
	it('writes VereinsBote with „Bote“ in the brand colour', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="en">
				<AppWordmark className="text-lg" />
			</LocaleProvider>,
		);

		expect(html).toBe('<span class="text-lg">Vereins<span class="text-brand">Bote</span></span>');
	});
});

describe('the app icon', () => {
	it('is the mark as an SVG link', () => {
		expect(APP_ICON_LINK).toMatchObject({ rel: 'icon', type: 'image/svg+xml' });
		expect(APP_ICON_LINK.href).not.toBe('');
	});

	it('draws the same mark and follows the light or dark mode of the system', async () => {
		const svg = await readFile(new URL('../../assets/app-icon.svg', import.meta.url), 'utf8');

		for (const path of Object.values(MARK_PATHS)) expect(svg).toContain(path);

		expect(svg).toMatch(/@media \(prefers-color-scheme: ?dark\)/u);
		expect(svg).toContain('#4058f7');
		expect(svg).toContain('#7592ff');
	});
});
