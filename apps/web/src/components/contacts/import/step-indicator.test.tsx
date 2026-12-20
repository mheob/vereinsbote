import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { StepIndicator } from './step-indicator';

const STEPS = [
	{ id: 'file', label: 'Datei' },
	{ id: 'mapping', label: 'Zuordnung' },
	{ id: 'preview', label: 'Vorschau' },
] as const;

describe(StepIndicator, () => {
	it('lists the steps in an ordered list named by its label', () => {
		const html = renderToStaticMarkup(
			<StepIndicator current="mapping" label="Schritte" steps={STEPS} />,
		);

		expect(html).toMatch(/<ol[^>]*aria-label="Schritte"/u);
		expect(html.match(/<li/gu)).toHaveLength(STEPS.length);
	});

	it('marks only the current step with aria-current', () => {
		const html = renderToStaticMarkup(
			<StepIndicator current="mapping" label="Schritte" steps={STEPS} />,
		);

		expect(html.match(/aria-current="step"/gu)).toHaveLength(1);
		expect(html).toMatch(/aria-current="step"[^>]*>.*Zuordnung/su);
	});

	it('says in text which steps are done, so colour is not the only sign', () => {
		const html = renderToStaticMarkup(
			<StepIndicator current="preview" doneLabel="erledigt" label="Schritte" steps={STEPS} />,
		);

		expect(html.match(/erledigt/gu)).toHaveLength(2);
	});
});
