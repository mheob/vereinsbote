import { describe, expect, it, vi } from 'vite-plus/test';

import { renderHook } from '@/components/hook-harness';
import type { OccasionRecord } from '@/server/occasions/occasions';

import { draftOf } from './rule-input';
import { useTriggerChoices } from './use-trigger-choices';

vi.mock(import('react'), async (importOriginal) => {
	const harness = await import('@/components/hook-harness');
	return {
		...(await importOriginal()),
		useCallback: harness.useCallback,
		useState: harness.useState,
	};
});

const SAVED: OccasionRecord = {
	activeSince: null,
	archivedAt: null,
	areaId: 'area-1',
	dateRule: null,
	documentType: null,
	id: 'occasion-1',
	kind: 'personal',
	lastWaveAt: null,
	name: 'Einladung',
	openWaves: 0,
	senderId: 'sender-1',
	templateId: 'template-1',
	trigger: 'manual',
	unsubscribe: true,
	version: 1,
	waves: 0,
};

const BIRTHDAYS: OccasionRecord = {
	...SAVED,
	dateRule: {
		field: 'birthDate',
		group: null,
		sendTime: '09:30',
		start: 18,
		step: 10,
		values: [50],
	},
	name: 'Geburtstag',
	trigger: 'dateRule',
	unsubscribe: false,
};

describe(useTriggerChoices, () => {
	it('starts a new occasion as a manual circular with the unsubscribe link', () => {
		const { result } = renderHook(() => useTriggerChoices(null));

		expect(result.current).toMatchObject({
			documentType: null,
			draft: draftOf(null),
			kind: 'circular',
			trigger: 'manual',
			unsubscribe: true,
		});
	});

	it('lets the link follow the kind until the user decides it', () => {
		const { result } = renderHook(() => useTriggerChoices(null));
		result.current.changeKind('personal');

		expect(result.current).toMatchObject({ kind: 'personal', unsubscribe: false });

		result.current.changeUnsubscribe(true);
		result.current.changeKind('circular');
		result.current.changeKind('personal');

		expect(result.current).toMatchObject({ kind: 'personal', unsubscribe: true });
	});

	it('makes a date rule personal, with the link of a personal occasion until decided', () => {
		const { result } = renderHook(() => useTriggerChoices(null));
		result.current.changeTrigger('dateRule');

		expect(result.current).toMatchObject({
			documentType: null,
			kind: 'personal',
			trigger: 'dateRule',
			unsubscribe: false,
		});

		result.current.changeUnsubscribe(true);

		expect(result.current.unsubscribe).toBe(true);
	});

	it('gives an invoice occasion its document type and never the link', () => {
		const { result } = renderHook(() => useTriggerChoices(null));
		result.current.changeUnsubscribe(true);
		result.current.changeTrigger('invoice');

		expect(result.current).toMatchObject({
			documentType: 'invoice',
			kind: 'personal',
			trigger: 'invoice',
			unsubscribe: false,
		});

		result.current.changeTrigger('creditNote');

		expect(result.current).toMatchObject({ documentType: 'creditNote', unsubscribe: false });
	});

	it('gives the manual kind and its link back when the trigger turns manual again', () => {
		const { result } = renderHook(() => useTriggerChoices(null));
		result.current.changeTrigger('invoice');
		result.current.changeTrigger('manual');

		expect(result.current).toMatchObject({
			documentType: null,
			kind: 'circular',
			trigger: 'manual',
			unsubscribe: true,
		});
	});

	it('keeps the choices of a saved occasion, its link included', () => {
		const { result } = renderHook(() => useTriggerChoices(SAVED));

		expect(result.current).toMatchObject({
			kind: 'personal',
			trigger: 'manual',
			unsubscribe: true,
		});

		result.current.changeKind('circular');
		result.current.changeKind('personal');

		expect(result.current.unsubscribe).toBe(true);
	});

	it('holds the date rule of a saved occasion and changes it in parts', () => {
		const { result } = renderHook(() => useTriggerChoices(BIRTHDAYS));

		expect(result.current).toMatchObject({
			draft: draftOf(BIRTHDAYS.dateRule),
			kind: 'personal',
			trigger: 'dateRule',
			unsubscribe: false,
		});

		result.current.changeDraft({ step: 5 });
		result.current.changeDraft({ valuesText: '60, 70' });

		expect(result.current.draft).toStrictEqual({
			...draftOf(BIRTHDAYS.dateRule),
			step: 5,
			valuesText: '60, 70',
		});
	});
});
