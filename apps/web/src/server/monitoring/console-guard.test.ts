import { describe, expect, it, vi } from 'vite-plus/test';

import type { ErrorSink } from '@/server/monitoring/console-guard';
import { guardConsoleError } from '@/server/monitoring/console-guard';

const REACT_LINE = 'Error in renderToReadableStream:';
const LABEL = 'ECONNRESET (cause: 28P01)';

function failure(): Error {
	const cause = Object.assign(new Error('refused for bob@example.org'), { code: '28P01' });
	return Object.assign(new Error('connection reset for alice@example.org', { cause }), {
		code: 'ECONNRESET',
	});
}

function guarded(): { earlier: ReturnType<typeof vi.fn<ErrorSink['error']>>; target: ErrorSink } {
	const earlier = vi.fn<ErrorSink['error']>();
	const target: ErrorSink = { error: earlier };
	guardConsoleError(target);
	return { earlier, target };
}

describe('the console guard', () => {
	it('cuts an error to its label', () => {
		const { earlier, target } = guarded();

		target.error(REACT_LINE, failure());

		expect(earlier).toHaveBeenCalledExactlyOnceWith(REACT_LINE, LABEL);
		expect(JSON.stringify(earlier.mock.calls)).not.toMatch(/alice|bob|example\.org|\bat /u);
	});

	it('keeps the label where the error was', () => {
		const { earlier, target } = guarded();

		target.error('%s failed', failure());

		expect(earlier).toHaveBeenCalledExactlyOnceWith('%s failed', LABEL);
	});

	it('passes texts and numbers unchanged', () => {
		const { earlier, target } = guarded();

		target.error('tick chain failed', 'E_X', 3);

		expect(earlier).toHaveBeenCalledExactlyOnceWith('tick chain failed', 'E_X', 3);
	});

	it('leaves out objects, null, functions and the React info', () => {
		const { earlier, target } = guarded();

		target.error(REACT_LINE, failure(), { componentStack: '\n    at Page' }, null, vi.fn());

		expect(earlier).toHaveBeenCalledExactlyOnceWith(REACT_LINE, LABEL);
	});

	it('says so when nothing is left, and leaves a call without arguments alone', () => {
		const { earlier, target } = guarded();

		target.error({ message: 'for alice@example.org' });
		target.error();

		expect(earlier).toHaveBeenNthCalledWith(1, 'console.error output omitted');
		expect(earlier).toHaveBeenNthCalledWith(2);
	});

	it('names an error whose label cannot be read', () => {
		const { earlier, target } = guarded();
		const hostile = new Error('for alice@example.org');
		Object.defineProperty(hostile, 'code', {
			get: () => {
				throw new Error('no code');
			},
		});

		target.error(REACT_LINE, hostile);

		expect(earlier).toHaveBeenCalledExactlyOnceWith(REACT_LINE, 'unknown');
	});

	it('calls the earlier function on the target', () => {
		const { earlier, target } = guarded();

		target.error('x');

		expect(earlier.mock.contexts[0]).toBe(target);
	});

	it('wraps once, also across a fresh copy of the module', async () => {
		const { earlier, target } = guarded();
		const guard = target.error;
		guardConsoleError(target);
		vi.resetModules();
		const fresh = await import('@/server/monitoring/console-guard');
		fresh.guardConsoleError(target);

		target.error('x');

		expect(target.error).toBe(guard);
		expect(earlier).toHaveBeenCalledOnce();
	});

	it('does not throw for a target it cannot change', () => {
		const earlier = vi.fn<ErrorSink['error']>();
		const target: ErrorSink = Object.freeze({ error: earlier });

		expect(() => {
			guardConsoleError(target);
		}).not.toThrow();
		expect(target.error).toBe(earlier);
	});
});
