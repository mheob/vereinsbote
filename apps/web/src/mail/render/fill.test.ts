import { describe, expect, it } from 'vite-plus/test';

import type { CompiledMail } from './compile';
import type { FilledMail } from './fill';
import { fillMail } from './fill';

const FORGED = 'An\uE0001\uE001na';

const compiled: CompiledMail = {
	html: [
		{ kind: 'text', value: '<p>Hallo ' },
		{ index: 0, kind: 'slot' },
		{ kind: 'text', value: ', ' },
		{ index: 1, kind: 'slot' },
		{ kind: 'text', value: '</p>' },
	],
	preheader: [{ index: 1, kind: 'slot' }],
	slots: [
		{ fallback: null, key: 'contact.firstName' },
		{ fallback: 'Musterstadt', key: 'contact.city' },
	],
	subject: [
		{ kind: 'text', value: 'Für ' },
		{ index: 0, kind: 'slot' },
	],
	text: [
		{ kind: 'text', value: 'Hallo ' },
		{ index: 0, kind: 'slot' },
	],
};

/**
 * Fills a compiled mail and expects success.
 *
 * @param mail The compiled mail.
 * @param values The values.
 * @returns The filled mail.
 */
function filled(mail: CompiledMail, values: ReadonlyMap<string, string>): FilledMail {
	const result = fillMail(mail, values);
	if (!result.ok) throw new Error(`fill failed: ${result.missing.join(', ')}`);
	return result.mail;
}

describe(fillMail, () => {
	it('fills every part of the mail', () => {
		const result = fillMail(
			compiled,
			new Map([
				['contact.firstName', 'Anna'],
				['contact.city', 'Beispielstadt'],
			]),
		);

		expect(result).toStrictEqual({
			mail: {
				html: '<p>Hallo Anna, Beispielstadt</p>',
				preheader: 'Beispielstadt',
				subject: 'Für Anna',
				text: 'Hallo Anna',
			},
			ok: true,
		});
	});

	it('escapes values in HTML but not in plain text', () => {
		const mail = filled(compiled, new Map([['contact.firstName', `Anna <b>&"'`]]));

		expect(mail.html).toBe('<p>Hallo Anna &lt;b&gt;&amp;&quot;&#39;, Musterstadt</p>');
		expect(mail.text).toBe(`Hallo Anna <b>&"'`);
		expect(mail.subject).toBe(`Für Anna <b>&"'`);
	});

	it('keeps the subject and the preview text on one line', () => {
		const mail = filled(
			compiled,
			new Map([
				['contact.firstName', 'Abel\r\nBcc: x@example.org'],
				['contact.city', 'Ort\nX-Header: y'],
			]),
		);

		expect(mail.subject).toBe('Für Abel Bcc: x@example.org');
		expect(mail.preheader).toBe('Ort X-Header: y');
	});

	it('inserts a value as it is and never reads it again', () => {
		const mail = filled(
			compiled,
			new Map([
				['contact.firstName', '{{contact.city}}'],
				['contact.city', 'Beispielstadt'],
			]),
		);

		expect(mail.text).toBe('Hallo {{contact.city}}');
	});

	it('drops forged markers from values', () => {
		const mail = filled(compiled, new Map([['contact.firstName', FORGED]]));

		expect(mail.text).toBe('Hallo An1na');
		expect(mail.html).toBe('<p>Hallo An1na, Musterstadt</p>');
	});

	it('uses the fallback, accepts an empty one and treats an empty value as missing', () => {
		const optional: CompiledMail = {
			...compiled,
			slots: [
				{ fallback: '', key: 'contact.firstName' },
				{ fallback: 'Musterstadt', key: 'contact.city' },
			],
		};
		const mail = filled(optional, new Map([['contact.city', '   ']]));

		expect(mail.html).toBe('<p>Hallo , Musterstadt</p>');
		expect(mail.subject).toBe('Für');
	});

	it('treats a value of markers and spaces only as missing, never as an empty value', () => {
		const onlyMarkers = new Map([['contact.firstName', ' \uE000\uE001 ']]);

		expect(fillMail(compiled, onlyMarkers)).toStrictEqual({
			missing: ['contact.firstName'],
			ok: false,
		});

		const withFallback = new Map([
			['contact.city', '\uE000\uE001'],
			['contact.firstName', 'Anna'],
		]);

		expect(filled(compiled, withFallback).preheader).toBe('Musterstadt');
	});

	it('reports all missing keys once, sorted', () => {
		const many: CompiledMail = {
			html: [
				{ index: 0, kind: 'slot' },
				{ index: 1, kind: 'slot' },
				{ index: 2, kind: 'slot' },
			],
			preheader: [],
			slots: [
				{ fallback: null, key: 'contact.memberNumber' },
				{ fallback: null, key: 'contact.birthDate' },
				{ fallback: 'x', key: 'contact.city' },
			],
			subject: [{ index: 0, kind: 'slot' }],
			text: [],
		};

		expect(fillMail(many, new Map([['contact.memberNumber', '']]))).toStrictEqual({
			missing: ['contact.birthDate', 'contact.memberNumber'],
			ok: false,
		});
	});

	it('keeps the line breaks of other values as they are', () => {
		const mail = filled(compiled, new Map([['contact.firstName', 'An\r\nna']]));

		expect(mail.html).toBe('<p>Hallo An\r\nna, Musterstadt</p>');
		expect(mail.text).toBe('Hallo An\r\nna');
	});
});

describe('the personal note', () => {
	/** A mail whose second paragraph is the note alone, as the compiler marks it. */
	const withNote: CompiledMail = {
		html: [
			{ kind: 'text', value: '<p>Hallo ' },
			{ index: 0, kind: 'slot' },
			{ kind: 'text', value: '</p>' },
			{
				index: 1,
				kind: 'section',
				parts: [
					{ kind: 'text', value: '<p>' },
					{ index: 1, kind: 'slot' },
					{ kind: 'text', value: '</p>' },
				],
			},
			{ kind: 'text', value: '<p>Gruß</p>' },
		],
		preheader: [],
		slots: [
			{ fallback: null, key: 'contact.firstName' },
			{ fallback: null, key: 'invoice.note' },
		],
		subject: [{ kind: 'text', value: 'Rechnung' }],
		text: [
			{ kind: 'text', value: 'Hallo ' },
			{ index: 0, kind: 'slot' },
			{
				index: 1,
				kind: 'section',
				parts: [
					{ kind: 'text', value: '\n\n' },
					{ index: 1, kind: 'slot' },
				],
			},
			{ kind: 'text', value: '\n\nGruß' },
		],
	};

	it.each(['', '  ', '\r\n', '\uE000\uE001'])('leaves out the paragraph of the note %j', (note) => {
		const mail = filled(
			withNote,
			new Map([
				['contact.firstName', 'Anna'],
				['invoice.note', note],
			]),
		);

		expect(mail.html).toBe('<p>Hallo Anna</p><p>Gruß</p>');
		expect(mail.text).toBe('Hallo Anna\n\nGruß');
	});

	it('never misses the note', () => {
		const result = fillMail(withNote, new Map([['contact.firstName', 'Anna']]));

		expect(result).toStrictEqual({
			mail: {
				html: '<p>Hallo Anna</p><p>Gruß</p>',
				preheader: '',
				subject: 'Rechnung',
				text: 'Hallo Anna\n\nGruß',
			},
			ok: true,
		});
	});

	it('keeps the paragraph of a note and its line breaks: <br> in HTML, line feeds in plain text', () => {
		const mail = filled(
			withNote,
			new Map([
				['contact.firstName', 'Anna'],
				['invoice.note', 'Danke!\r\nBis bald\rund\nTschüss'],
			]),
		);

		expect(mail.html).toBe(
			'<p>Hallo Anna</p><p>Danke!<br>Bis bald<br>und<br>Tschüss</p><p>Gruß</p>',
		);
		expect(mail.text).toBe('Hallo Anna\n\nDanke!\nBis bald\nund\nTschüss\n\nGruß');
	});

	it('escapes the note before its line breaks and never reads it again', () => {
		const mail = filled(
			withNote,
			new Map([
				['contact.firstName', 'Anna'],
				['invoice.note', '{{contact.firstName}} <b>\n<br>'],
			]),
		);

		expect(mail.html).toContain('<p>{{contact.firstName}} &lt;b&gt;<br>&lt;br&gt;</p>');
		expect(mail.text).toContain('{{contact.firstName}} <b>\n<br>');
	});

	it('writes an empty note into a paragraph that has other text', () => {
		const inline: CompiledMail = {
			...withNote,
			html: [
				{ kind: 'text', value: '<p>Hinweis: ' },
				{ index: 1, kind: 'slot' },
				{ kind: 'text', value: '</p>' },
			],
			text: [
				{ kind: 'text', value: 'Hinweis: ' },
				{ index: 1, kind: 'slot' },
			],
		};
		const mail = filled(
			inline,
			new Map([
				['contact.firstName', 'Anna'],
				['invoice.note', ''],
			]),
		);

		expect(mail.html).toBe('<p>Hinweis: </p>');
		expect(mail.text).toBe('Hinweis: ');
	});

	it('puts the note on one line in the subject', () => {
		const inSubject: CompiledMail = { ...withNote, subject: [{ index: 1, kind: 'slot' }] };
		const mail = filled(
			inSubject,
			new Map([
				['contact.firstName', 'Anna'],
				['invoice.note', 'Danke!\r\nBis bald'],
			]),
		);

		expect(mail.subject).toBe('Danke! Bis bald');
	});
});
