import { describe, expect, it } from 'vite-plus/test';

import { earlierRunFileCount } from './old-files';

describe(earlierRunFileCount, () => {
	it('counts the own free files that are not part of the run', () => {
		expect(earlierRunFileCount(['a', 'b', 'c'], ['b'])).toBe(2);
	});

	it('counts none when every file belongs to the run', () => {
		expect(earlierRunFileCount(['a', 'b'], ['b', 'a', 'x'])).toBe(0);
	});

	it('counts all without a run', () => {
		expect(earlierRunFileCount(['a', 'b'], [])).toBe(2);
	});
});
