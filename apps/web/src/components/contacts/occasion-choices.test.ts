import { describe, expect, it } from 'vite-plus/test';

import { matchingChoices } from './occasion-choices';

const CHOICES: readonly Readonly<{ id: string; label: string }>[] = [
	{ id: 'a', label: 'Sommerfest (Veranstaltungen)' },
	{ id: 'b', label: 'Geburtstag (Mitglieder)' },
];
const labelOf = ({ label }: Readonly<{ label: string }>): string => label;
const insensitive = (text: string, part: string): boolean =>
	text.toLowerCase().includes(part.toLowerCase());
const includes = (text: string, part: string): boolean => text.includes(part);

describe(matchingChoices, () => {
	it('keeps every choice for an empty input', () => {
		expect(matchingChoices(CHOICES, '', labelOf, includes)).toStrictEqual(CHOICES);
	});

	it('keeps the choices whose label contains the input', () => {
		expect(matchingChoices(CHOICES, 'Geburt', labelOf, includes)).toStrictEqual([CHOICES[1]]);
		expect(matchingChoices(CHOICES, 'xyz', labelOf, includes)).toStrictEqual([]);
	});

	it('matches by the given comparison', () => {
		expect(matchingChoices(CHOICES, 'sommer', labelOf, insensitive)).toStrictEqual([CHOICES[0]]);
		expect(matchingChoices(CHOICES, 'sommer', labelOf, includes)).toStrictEqual([]);
	});
});
