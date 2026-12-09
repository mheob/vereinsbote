import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { emptyTemplate } from '@/mail/starters/starters';
import { setFieldAreas } from '@/server/contacts/settings';
import { senderAreas } from '@/server/db/schema';
import { getOccasion } from '@/server/occasions/occasions';
import { insertOccasion } from '@/server/occasions/testing';
import { APP_ORIGIN } from '@/server/templates/testing';

import type { DayProblem, ReadyTemplate } from './compile';
import { checkOccasion } from './compile';
import { greetingWith, saveOccasionTemplate, setUpDateRuleClub } from './testing';

/**
 * The template that compiled, which a test expects.
 *
 * @param compiled What `checkOccasion` gave.
 * @returns The compiled template.
 * @throws {Error} When it named a problem instead.
 */
function readyOf(
	compiled: Readonly<{ mail: ReadyTemplate } | { problem: DayProblem }>,
): ReadyTemplate {
	if ('problem' in compiled) throw new Error(`The template did not compile: ${compiled.problem}`);
	return compiled.mail;
}

describe(checkOccasion, () => {
	it('compiles the template of an occasion in German, as its waves send it', async () => {
		const c = await setUpDateRuleClub();
		await saveOccasionTemplate(c, greetingWith('occasion.years'));
		const ready = readyOf(await checkOccasion(c.db, c.occasion, APP_ORIGIN));

		expect(ready).toMatchObject({
			problem: null,
			templateId: c.occasion.templateId,
			templateVersion: 2,
		});
		expect(ready.mail.slots).toContainEqual(expect.objectContaining({ key: 'occasion.years' }));
	});

	it('names a field the area no longer sees', async () => {
		const c = await setUpDateRuleClub();
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});

		await expect(checkOccasion(c.db, c.occasion, APP_ORIGIN)).resolves.toStrictEqual({
			problem: 'field',
		});
	});

	it('names a missing required brand value apart from a template that does not compile', async () => {
		const c = await setUpDateRuleClub();
		await saveOccasionTemplate(
			c,
			emptyTemplate({ name: 'Glückwunsch', subject: 'Neu auf {{brand.website}}' }),
		);

		await expect(checkOccasion(c.db, c.occasion, APP_ORIGIN)).resolves.toStrictEqual({
			problem: 'missingBrand',
		});

		// The occasion sends no unsubscribe link, so a template that places one cannot go out.
		await saveOccasionTemplate(c, greetingWith('unsubscribe.url'));

		await expect(checkOccasion(c.db, c.occasion, APP_ORIGIN)).resolves.toStrictEqual({
			problem: 'compile',
		});
	});

	it('names a template with event values, which only a manual wave fills, as not compiling', async () => {
		const c = await setUpDateRuleClub();
		await saveOccasionTemplate(c, greetingWith('event.title'));

		await expect(checkOccasion(c.db, c.occasion, APP_ORIGIN)).resolves.toStrictEqual({
			problem: 'compile',
		});
	});

	it('names a sender that is no longer released to the area', async () => {
		const c = await setUpDateRuleClub();
		await c.db
			.delete(senderAreas)
			.where(
				and(eq(senderAreas.senderId, c.occasion.senderId), eq(senderAreas.areaId, c.membersAreaId)),
			);

		await expect(checkOccasion(c.db, c.occasion, APP_ORIGIN)).resolves.toStrictEqual({
			problem: 'senderNotReleased',
		});
	});

	it('refuses an occasion without a date rule', async () => {
		const c = await setUpDateRuleClub();
		const id = await insertOccasion(c.db, c.admin, c.membersAreaId, 'Einladungen');
		const manual = await getOccasion(c.db, c.reader, id);

		await expect(checkOccasion(c.db, manual, APP_ORIGIN)).rejects.toThrow(TypeError);
	});
});
