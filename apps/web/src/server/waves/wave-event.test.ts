import { describe, expect, it } from 'vite-plus/test';

import { SAMPLE_EVENT } from '@/server/events/event';
import { ICS_CONTENT_TYPE, icsOf } from '@/server/events/ics';

import { checkedEvent, probeFiles, testMailEventFiles, waveEventFiles } from './wave-event';

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');
const WAVE_ID = '6f1c2a5e-8d4b-4c1e-9a7f-2b3c4d5e6f70';
const FLYER = { name: 'flyer.pdf', size: 2000, type: 'application/pdf' } as const;

/**
 * The text of the only file of a list.
 *
 * @param files The files.
 * @returns The decoded bytes of the first.
 */
function textOf(files: readonly Readonly<{ bytes: Uint8Array }>[]): string {
	return new TextDecoder().decode(files[0]?.bytes);
}

describe(checkedEvent, () => {
	it('gives none for no event, the trimmed event for a valid one and invalid otherwise', () => {
		expect(checkedEvent(null, NOW)).toBeNull();
		expect(checkedEvent({ ...SAMPLE_EVENT, title: ' Sommerfest ' }, NOW)).toStrictEqual(
			SAMPLE_EVENT,
		);
		expect(checkedEvent({ ...SAMPLE_EVENT, end: '2027-06-12T17:00' }, NOW)).toBe('invalid');
	});

	it('judges the range from the club day of the instant, not the UTC day', () => {
		const ahead = { ...SAMPLE_EVENT, end: '2028-11-27T20:00', start: '2028-11-27T18:00' };

		expect(checkedEvent(ahead, NOW)).toBe('invalid');
		// 00:30 on 27 November in Berlin, still the 26th in UTC.
		expect(checkedEvent(ahead, new Date('2026-11-26T23:30:00.000Z'))).toStrictEqual(ahead);
	});
});

describe(probeFiles, () => {
	it('counts the .ics last with the length of the real one', () => {
		const at = { appOrigin: 'https://bote.example.org', now: NOW };
		const real = icsOf(SAMPLE_EVENT, { host: 'bote.example.org', stamp: NOW, waveId: WAVE_ID });

		expect(probeFiles([FLYER], SAMPLE_EVENT, at)).toStrictEqual([
			FLYER,
			{
				name: 'Sommerfest.ics',
				size: new TextEncoder().encode(real).byteLength,
				type: ICS_CONTENT_TYPE,
			},
		]);
	});

	it('counts no .ics without an event or for an event without one', () => {
		const at = { appOrigin: 'https://bote.example.org', now: NOW };

		expect(probeFiles([FLYER], null, at)).toStrictEqual([FLYER]);
		expect(probeFiles([FLYER], { ...SAMPLE_EVENT, ics: false }, at)).toStrictEqual([FLYER]);
	});
});

describe(waveEventFiles, () => {
	it('makes the .ics of the wave from its id and creation, the same every time', () => {
		const wave = { createdAt: NOW, event: SAMPLE_EVENT, id: WAVE_ID };
		const files = waveEventFiles(wave, 'bote.example.org');

		expect(files).toStrictEqual(waveEventFiles(wave, 'bote.example.org'));
		expect(files).toMatchObject([{ contentType: ICS_CONTENT_TYPE, filename: 'Sommerfest.ics' }]);
		expect(textOf(files)).toBe(
			icsOf(SAMPLE_EVENT, { host: 'bote.example.org', stamp: NOW, waveId: WAVE_ID }),
		);
	});

	it('makes none for a wave without an event', () => {
		expect(waveEventFiles({ createdAt: NOW, event: null, id: WAVE_ID }, 'x.example')).toStrictEqual(
			[],
		);
	});
});

describe(testMailEventFiles, () => {
	it('gives each test mail a UID of its own and the instant as DTSTAMP', () => {
		const once = textOf(testMailEventFiles(SAMPLE_EVENT, 'https://bote.example.org', NOW));
		const twice = textOf(testMailEventFiles(SAMPLE_EVENT, 'https://bote.example.org', NOW));

		expect(once).toMatch(/\r\nUID:[\da-f-]{36}@bote\.example\.org\r\n/u);
		expect(once).toContain('\r\nDTSTAMP:20261126T090000Z\r\n');
		expect(once).not.toBe(twice);
	});

	it('gives none without an event', () => {
		expect(testMailEventFiles(null, 'https://bote.example.org', NOW)).toStrictEqual([]);
	});
});
