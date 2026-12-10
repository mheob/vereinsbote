import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { renderHook } from './hook-harness';
import { useMountedText } from './use-mounted-text';

vi.mock(import('react'), async (importOriginal) => {
	const harness = await import('./hook-harness');
	return { ...(await importOriginal()), useEffect: harness.useEffect, useState: harness.useState };
});

describe(useMountedText, () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('shows nothing before the delay', () => {
		const { result } = renderHook(() => useMountedText('x'));

		expect(result.current).toBeNull();

		vi.advanceTimersByTime(99);

		expect(result.current).toBeNull();
	});

	it('shows the text after the delay', () => {
		const { result } = renderHook(() => useMountedText('x'));
		vi.advanceTimersByTime(100);

		expect(result.current).toBe('x');
	});

	it('passes later changes at once', () => {
		let text: string | null = 'x';
		const { rerender, result } = renderHook(() => useMountedText(text));
		vi.advanceTimersByTime(100);
		text = 'y';
		rerender();

		expect(result.current).toBe('y');

		text = null;
		rerender();

		expect(result.current).toBeNull();
	});

	it('takes a delay of its own', () => {
		const { result } = renderHook(() => useMountedText('x', 30));
		vi.advanceTimersByTime(29);

		expect(result.current).toBeNull();

		vi.advanceTimersByTime(1);

		expect(result.current).toBe('x');
	});

	it('clears its timer when it unmounts before the delay', () => {
		const { unmount } = renderHook(() => useMountedText('x', 30));
		vi.advanceTimersByTime(10);

		expect(vi.getTimerCount()).toBe(1);

		unmount();

		expect(vi.getTimerCount()).toBe(0);
	});
});
