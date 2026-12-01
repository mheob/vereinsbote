import { describe, expect, it } from 'vite-plus/test';

import { namedKey, previewMarkerKey, previewSundayOf } from './preview-marker';

describe(previewMarkerKey, () => {
	it('keys the preview by area and Sunday', () => {
		expect(previewMarkerKey('area-1', '2026-11-29')).toBe('date_rule_preview:area-1:2026-11-29');
	});
});

describe(namedKey, () => {
	it('names a member like the logbook: occasion, contact key and year', () => {
		expect(namedKey({ contactKey: 'nr:4', occasionId: 'occasion-1', year: 2026 })).toBe(
			'occasion-1|nr:4|2026',
		);
	});
});

describe(previewSundayOf, () => {
	it.each([
		['2026-11-30', '2026-11-29'],
		['2026-12-03', '2026-11-29'],
		['2026-12-05', '2026-11-29'],
		// A Sunday is the last day of the week the preview of the Sunday before lists.
		['2026-12-06', '2026-11-29'],
		['2026-12-07', '2026-12-06'],
		['2027-01-01', '2026-12-27'],
	])('finds the preview of %s on %s', (day, sunday) => {
		expect(previewSundayOf(day)).toBe(sunday);
	});
});
