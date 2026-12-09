import { toCalendarDateTime, today } from '@internationalized/date';
import { describe, expect, it, vi } from 'vite-plus/test';

import { renderHook } from '@/components/hook-harness';
import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import { emptyTemplate } from '@/mail/starters/starters';

import type { FlowEventPage } from './flow-event';
import { useFlowEvent } from './flow-event';

vi.mock(import('react'), async (importOriginal) => {
	const harness = await import('@/components/hook-harness');
	return {
		...(await importOriginal()),
		useCallback: harness.useCallback,
		useEffect: harness.useEffect,
		useMemo: harness.useMemo,
		useState: harness.useState,
	};
});

/** A day a month after the club's today, at 18:00: always within the two years an event may lie ahead. */
const START = toCalendarDateTime(today('Europe/Berlin').add({ months: 1 })).set({ hour: 18 });

/**
 * The page of a flow whose template has a subject.
 *
 * @param subject The subject.
 * @returns The page.
 */
function pageWith(subject: string): FlowEventPage {
	return {
		appOrigin: 'https://verein.example.org',
		brand: DEFAULT_BRAND,
		occasion: { unsubscribe: false },
		template: { input: emptyTemplate({ name: 'Einladung', subject }), layouts: [], media: {} },
	};
}

describe(useFlowEvent, () => {
	it('gives no event and needs none for a template without event placeholders', async () => {
		const page = pageWith('Einladung');
		const { result } = renderHook(() => useFlowEvent(page));
		await vi.waitFor(() => {
			expect(result.current.source.subject).toBe('Einladung');
		});

		expect(result.current).toMatchObject({
			event: null,
			invalid: false,
			section: { draft: { used: false }, required: false },
		});
	});

	it('needs an event once the template is compiled with an event placeholder', async () => {
		const page = pageWith('Einladung zu {{event.title}}');
		const { result } = renderHook(() => useFlowEvent(page));
		await vi.waitFor(() => {
			expect(result.current.section.required).toBe(true);
		});

		expect(result.current).toMatchObject({
			event: null,
			invalid: true,
			section: { draft: { used: true }, required: true },
		});
	});

	it('gives the checked event of a complete draft, the same object until it changes', async () => {
		const page = pageWith('Einladung zu {{event.title}}');
		const { rerender, result } = renderHook(() => useFlowEvent(page));
		await vi.waitFor(() => {
			expect(result.current.section.required).toBe(true);
		});
		const { draft, onChange } = result.current.section;
		onChange({
			...draft,
			end: START.add({ hours: 5 }),
			location: ' Vereinsheim ',
			start: START,
			title: 'Sommerfest',
		});

		expect(result.current).toMatchObject({
			event: {
				allDay: false,
				end: START.add({ hours: 5 }).toString().slice(0, 16),
				ics: false,
				location: 'Vereinsheim',
				start: START.toString().slice(0, 16),
				title: 'Sommerfest',
			},
			invalid: false,
		});

		const { counted, event } = result.current;
		rerender();

		expect(result.current.event).toBe(event);
		expect(result.current.counted).toBe(counted);
		expect(counted).toStrictEqual(event);
	});

	it('marks a checked event that starts in the past, and one ahead not', async () => {
		const page = pageWith('Einladung zu {{event.title}}');
		const { result } = renderHook(() => useFlowEvent(page));
		await vi.waitFor(() => {
			expect(result.current.section.required).toBe(true);
		});

		expect(result.current.section.past).toBe(false);

		const { draft, onChange } = result.current.section;
		const yesterday = toCalendarDateTime(today('Europe/Berlin').add({ days: -1 })).set({
			hour: 18,
		});
		const filled = { ...draft, location: 'Vereinsheim', title: 'Sommerfest' };
		onChange({ ...filled, end: yesterday.add({ hours: 5 }), start: yesterday });

		expect(result.current).toMatchObject({ invalid: false, section: { past: true } });

		onChange({ ...filled, end: START.add({ hours: 5 }), start: START });

		expect(result.current.section.past).toBe(false);
	});

	it('counts a wrong event as typed while it gives the wave none', async () => {
		const page = pageWith('Einladung zu {{event.title}}');
		const { result } = renderHook(() => useFlowEvent(page));
		await vi.waitFor(() => {
			expect(result.current.section.required).toBe(true);
		});

		// The section is used but empty: nothing is counted, the template's event is missing.
		expect(result.current).toMatchObject({ counted: null, event: null, invalid: true });

		const { draft, onChange } = result.current.section;
		onChange({
			...draft,
			end: START.add({ hours: -1 }),
			location: 'Vereinsheim',
			start: START,
			title: 'Sommerfest',
		});

		expect(result.current).toMatchObject({
			counted: { end: START.add({ hours: -1 }).toString().slice(0, 16), title: 'Sommerfest' },
			event: null,
			invalid: true,
		});
	});

	it('shows the errors of the fields as the user types', async () => {
		const page = pageWith('Einladung');
		const { result } = renderHook(() => useFlowEvent(page));
		const { draft, onChange } = result.current.section;
		onChange({ ...draft, title: '  ', used: true });
		await vi.waitFor(() => {
			expect(result.current.section.errors.title).toBe(true);
		});

		expect(result.current.invalid).toBe(true);
	});
});
