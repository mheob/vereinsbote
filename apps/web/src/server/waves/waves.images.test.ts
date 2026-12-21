import { randomUUID } from 'node:crypto';

import { count } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { waves } from '@/server/db/schema';
import { getOccasion } from '@/server/occasions/occasions';
import { loadTemplate } from '@/server/templates/templates';
import { APP_ORIGIN } from '@/server/templates/testing';

import { compileTemplate } from './compile-template';
import { WaveImageGoneError } from './errors';
import { setUpWaveClub } from './testing';
import { insertFlowWave } from './waves';

describe(insertFlowWave, () => {
	it('refuses a wave whose compiled mail shows an image deleted since the compilation', async () => {
		const c = await setUpWaveClub();
		const occasion = await getOccasion(c.db, c.sender, c.occasionId);
		const template = await loadTemplate(c.db, c.templateId);
		const compiled = await compileTemplate(
			c.db,
			template,
			{ event: null, trigger: 'manual', unsubscribe: occasion.unsubscribe },
			APP_ORIGIN,
		);
		const row = {
			event: null,
			notBefore: null,
			occasion,
			requestId: randomUUID(),
			senderId: c.senderId,
			template: { ...compiled, mediaIds: [...compiled.mediaIds, 'goneLogoGoneLogoGone12'] },
		};

		await expect(c.db.transaction(async (tx) => insertFlowWave(tx, c.sender, row))).rejects.toThrow(
			WaveImageGoneError,
		);
		await expect(c.db.select({ n: count() }).from(waves)).resolves.toStrictEqual([{ n: 0 }]);
	});
});
