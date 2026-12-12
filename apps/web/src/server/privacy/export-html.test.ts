import { describe, expect, it } from 'vite-plus/test';

import type { ContactExport } from './export-data';
import { renderContactExport } from './export-html';

const EVIL_NAME = '</td><script>alert(1)</script>';
const EVIL_OCCASION = '"><img src=x onerror=alert(1)>';
const NBSP = '\u00A0';
const EVIL_SUBJECT = 'Hallo {{contact.firstName}} <b>fett</b>';

function baseExport(overrides: Partial<ContactExport> = {}): ContactExport {
	return {
		audit: [{ action: 'contact.suppressed', at: '2026-03-04T08:30:00.000Z' }],
		bounces: [{ at: '2026-05-01T10:00:00.000Z', email: 'a@example.org', source: 'resend' }],
		clubName: 'Testverein e.V.',
		createdOn: '2026-12-11',
		fields: [
			{ label: { field: 'firstName' }, value: EVIL_NAME },
			{ label: { field: 'birthDate' }, value: '1990-02-03' },
			{ label: { field: 'groups' }, value: 'Jugend, Vorstand' },
			{ label: { custom: EVIL_NAME }, value: 'x' },
		],
		former: false,
		gaps: {
			areaNames: ['Finanzen'],
			fields: [
				{ areaNames: ['Vorstand'], name: { field: 'address' } },
				{ areaNames: ['Finanzen', 'Vorstand'], name: { custom: 'Bonität' } },
			],
		},
		kind: 'member',
		logbook: [{ occasionName: 'Geburtstag', state: 'mail', year: 2026 }],
		mails: [
			{
				areaName: 'Sport',
				at: '2026-06-01T10:00:00.000Z',
				email: 'a@example.org',
				event: { start: '2026-08-01T18:00', title: 'Fest' },
				invoice: {
					amount: '12.50',
					currency: 'EUR',
					dueDate: '2026-07-01',
					files: ['R-1.pdf'],
					number: 'R-1',
				},
				occasionName: EVIL_OCCASION,
				status: 'sent',
				subject: EVIL_SUBJECT,
			},
		],
		optOuts: [
			{ areaName: 'Sport', at: '2026-04-01T10:00:00.000Z', occasionName: null },
			{ areaName: 'Sport', at: '2026-04-02T10:00:00.000Z', occasionName: EVIL_OCCASION },
		],
		retention: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 },
		suppression: { at: '2026-03-04T08:30:00.000Z' },
		...overrides,
	};
}

/**
 * @param html The document.
 * @param texts The texts to look for.
 * @returns The texts the document lacks.
 */
function missing(html: string, texts: readonly string[]): string[] {
	return texts.filter((text) => !html.includes(text));
}

/**
 * @param html The document.
 * @param texts The texts that must not be in it.
 * @returns The texts the document holds but must not.
 */
function found(html: string, texts: readonly string[]): string[] {
	return texts.filter((text) => html.includes(text));
}

function headings(html: string): string[] {
	return [...html.matchAll(/<h2>(?<title>.*?)<\/h2>/gu)].map((match) => match.groups?.title ?? '');
}

describe(renderContactExport, () => {
	it('writes a self-contained document that loads and runs nothing', () => {
		const { html } = renderContactExport(baseExport());

		expect(html.startsWith('<!doctype html>')).toBe(true);
		expect(
			missing(html, [
				'lang="de"',
				`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
				'@media print',
				'<th scope="col">',
			]),
		).toStrictEqual([]);
		expect(found(html, ['<script', 'src=', 'href='])).toStrictEqual([]);
	});

	it('orders the sections as the design does', () => {
		const { html } = renderContactExport(baseExport());

		expect(headings(html)).toStrictEqual([
			'Stammdaten',
			'Sperre, Widersprüche und unzustellbare Mails',
			'Versandprotokoll',
			'Automatische Mails',
			'Protokoll',
			'Nicht enthalten',
		]);
	});

	it('names the club, the day, the kind and the periods in the head', () => {
		const { html } = renderContactExport(baseExport());

		expect(
			missing(html, [
				'Testverein e.V.',
				'11.12.2026',
				'Mitglied',
				'Versandprotokoll 6 Monate',
				'Aktivitätsprotokoll 12 Monate',
			]),
		).toStrictEqual([]);
	});

	it('leaves the club out when it has no name', () => {
		expect(renderContactExport(baseExport({ clubName: null })).html).not.toContain('Verein</dt>');
		expect(renderContactExport(baseExport({ clubName: '' })).html).not.toContain('Verein</dt>');
	});

	it('escapes every value taken from the data', () => {
		const { html } = renderContactExport(baseExport());

		expect(
			missing(html, [
				'&lt;/td&gt;&lt;script&gt;alert(1)&lt;/script&gt;',
				'&quot;&gt;&lt;img src&#61;x onerror&#61;alert(1)&gt;',
				'Hallo {{contact.firstName}} &lt;b&gt;fett&lt;/b&gt;',
			]),
		).toStrictEqual([]);
		expect(found(html, [EVIL_NAME, EVIL_OCCASION, '<b>', '<img'])).toStrictEqual([]);
	});

	it('shows labels, dates, status and invoice values in German', () => {
		const { html } = renderContactExport(baseExport());

		expect(
			missing(html, [
				'Vorname',
				'Geburtsdatum',
				'03.02.1990',
				'Gesendet',
				'R-1',
				`12,50${NBSP}€`,
				'01.07.2026',
				'R-1.pdf',
				'01.08.2026',
				'Gesperrt seit 04.03.2026',
			]),
		).toStrictEqual([]);
	});

	it('shows instants in the club zone, not in UTC', () => {
		const { html } = renderContactExport(
			baseExport({
				audit: [{ action: 'contact.suppressed', at: '2026-07-01T22:30:00.000Z' }],
				suppression: { at: '2026-03-04T23:30:00.000Z' },
			}),
		);

		expect(missing(html, ['Gesperrt seit 05.03.2026', '02.07.2026, 00:30 Uhr'])).toStrictEqual([]);
		expect(found(html, ['UTC', '04.03.2026'])).toStrictEqual([]);
	});

	it('labels a logbook mail neutrally', () => {
		const { html } = renderContactExport(baseExport());

		expect(missing(html, ['<td>Mail</td>'])).toStrictEqual([]);
		expect(found(html, ['gesendet</td>'])).toStrictEqual([]);
	});

	it('has no master data section for a former contact but says so', () => {
		const { html } = renderContactExport(baseExport({ fields: null, former: true }));

		expect(headings(html)).not.toContain('Stammdaten');
		expect(missing(html, ['nicht mehr im Bestand'])).toStrictEqual([]);
	});

	it('names the gaps, the areas without rights and the key change limit', () => {
		const { html } = renderContactExport(baseExport());

		expect(
			missing(html, [
				'Adresse (Vorstand)',
				'Bonität (Finanzen, Vorstand)',
				'falls belegt',
				'Finanzen',
				'Änderung der Mitglieds- oder Kundennummer',
				'gilt sie als dieselbe',
			]),
		).toStrictEqual([]);
	});

	it('says nothing was left out for lack of rights, without pointing at areas', () => {
		const { html } = renderContactExport(baseExport({ gaps: { areaNames: [], fields: [] } }));

		expect(
			missing(html, ['wurde nichts weggelassen', 'Änderung der Mitglieds- oder Kundennummer']),
		).toStrictEqual([]);
		expect(found(html, ['diesen Bereichen', 'nachliefern'])).toStrictEqual([]);
	});

	it('names no personal value in the file name', () => {
		expect(renderContactExport(baseExport()).fileName).toBe('auskunft-mitglied-2026-12-11.html');
		expect(renderContactExport(baseExport({ kind: 'partner' })).fileName).toBe(
			'auskunft-partner-2026-12-11.html',
		);
	});

	it('renders empty parts as a plain sentence', () => {
		const { html } = renderContactExport(
			baseExport({
				audit: [],
				bounces: [],
				gaps: { areaNames: [], fields: [] },
				logbook: [],
				mails: [],
				optOuts: [],
				suppression: null,
			}),
		);

		expect(missing(html, ['Nicht gesperrt.', 'Keine Einträge.'])).toStrictEqual([]);
	});
});
