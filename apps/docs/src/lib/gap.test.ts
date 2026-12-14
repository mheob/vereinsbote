import { describe, expect, it } from 'vite-plus/test';

import { gapLabel } from './gap';

describe(gapLabel, () => {
	it('names a gap in German', () => {
		expect(gapLabel('de')).toBe('Lücke:');
	});

	it('names a gap in English', () => {
		expect(gapLabel('en')).toBe('Gap:');
	});
});
