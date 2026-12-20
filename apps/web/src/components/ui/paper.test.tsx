import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { EditorFieldPlaceholder } from '@/components/editor/editor-field-placeholder';

import { paperClass, paperFieldClass } from './paper';

describe('paper surfaces', () => {
	it('draw the fixed paper colours with a line of the theme', () => {
		expect(paperClass.split(' ')).toStrictEqual(
			expect.arrayContaining(['bg-paper', 'text-paper-fg', 'border', 'border-line']),
		);
		expect(paperFieldClass.split(' ')).toStrictEqual(
			expect.arrayContaining(['bg-paper', 'text-paper-fg', 'border', 'border-line-strong']),
		);
	});
});

describe(EditorFieldPlaceholder, () => {
	it('stands in for the field on paper, in both themes', () => {
		const html = renderToStaticMarkup(<EditorFieldPlaceholder label="Text" multiline />);

		expect(html).toContain(paperFieldClass);
	});
});
