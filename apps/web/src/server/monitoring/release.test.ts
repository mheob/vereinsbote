import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import { release } from './release';

const packageJson = z.object({ version: z.string() });

describe(release, () => {
	it('is vereinsbote@ plus the version of apps/web', async () => {
		const text = await readFile(path.join(import.meta.dirname, '../../../package.json'), 'utf8');
		const { version } = packageJson.parse(JSON.parse(text));

		expect(release()).toMatch(/^vereinsbote@\d+\.\d+\.\d+/u);
		expect(release()).toBe(`vereinsbote@${version}`);
	});
});
