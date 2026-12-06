import { describe, expect, it } from 'vite-plus/test';

import { readDroppedFile } from './read-dropped-file';

describe(readDroppedFile, () => {
	it('says a file is unreadable instead of failing when the reader fails', async () => {
		// The tests run without the browser's `DOMParser`: the reader cannot parse.
		const bytes = new TextEncoder().encode('<Invoice/>');

		await expect(readDroppedFile(bytes, 'application/xml')).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});

	it('says a PDF without an embedded invoice has none', async () => {
		const bytes = new TextEncoder().encode('%PDF-1.7\n%%EOF\n');
		const reading = await readDroppedFile(bytes, 'application/pdf');

		expect(reading.ok).toBe(false);
	});
});
