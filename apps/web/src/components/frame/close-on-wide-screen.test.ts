import { describe, expect, it } from 'vite-plus/test';

import type { WidthQuery } from './close-on-wide-screen';
import { closeOnWideScreen } from './close-on-wide-screen';

type FakeQuery = WidthQuery &
	Readonly<{ change: (matches: boolean) => void; isListening: () => boolean }>;

/**
 * A stand-in for `matchMedia`'s answer that the test can switch, as a rotated tablet does.
 *
 * @returns The query, narrow at first.
 */
function narrowQuery(): FakeQuery {
	let listener: (() => void) | null = null;
	const query = {
		addEventListener: (_type: 'change', added: () => void) => {
			listener = added;
		},
		change: (matches: boolean) => {
			query.matches = matches;
			listener?.();
		},
		isListening: () => listener !== null,
		matches: false,
		removeEventListener: (_type: 'change', removed: () => void) => {
			if (listener === removed) listener = null;
		},
	};
	return query;
}

/**
 * Counts how often the drawer was closed.
 *
 * @returns The counter and the close function to pass on.
 */
function closeCounter(): Readonly<{ close: () => void; count: () => number }> {
	let closed = 0;
	return {
		close: () => {
			closed += 1;
		},
		count: () => closed,
	};
}

describe(closeOnWideScreen, () => {
	it('closes the drawer when the window becomes wide', () => {
		const query = narrowQuery();
		const counter = closeCounter();
		closeOnWideScreen(query, counter.close);

		query.change(true);

		expect(counter.count()).toBe(1);
	});

	it('leaves the drawer open while the window stays narrow', () => {
		const query = narrowQuery();
		const counter = closeCounter();
		closeOnWideScreen(query, counter.close);

		query.change(false);

		expect(counter.count()).toBe(0);
	});

	it('stops listening when it is cleaned up', () => {
		const query = narrowQuery();
		const stop = closeOnWideScreen(query, closeCounter().close);

		stop();

		expect(query.isListening()).toBe(false);
	});
});
