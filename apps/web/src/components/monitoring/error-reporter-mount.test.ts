import { describe, expect, it, vi } from 'vite-plus/test';

import { startErrorReporter } from './error-reporter';

describe(startErrorReporter, () => {
	it('attaches no listener when reporting is off', () => {
		const target = new EventTarget();
		const add = vi.spyOn(target, 'addEventListener');
		startErrorReporter(false, target, () => '/')();

		expect(add).not.toHaveBeenCalled();
	});

	it('attaches the listeners when reporting is on and detaches them on cleanup', () => {
		const target = new EventTarget();
		const add = vi.spyOn(target, 'addEventListener');
		const remove = vi.spyOn(target, 'removeEventListener');
		const cleanup = startErrorReporter(true, target, () => '/');

		expect(add).toHaveBeenCalledTimes(4);

		cleanup();

		expect(remove).toHaveBeenCalledTimes(4);
	});
});
