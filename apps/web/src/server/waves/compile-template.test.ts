import { describe, expect, it } from 'vite-plus/test';

import { emptyTemplate } from '@/mail/starters/starters';
import { setUpClub, userWith } from '@/server/contacts/testing';
import { createTestDb } from '@/server/db/test-db';
import type { OccasionTrigger } from '@/server/occasions/limits';
import type { TemplateRecord } from '@/server/templates/templates';
import { loadTemplate } from '@/server/templates/templates';
import { APP_ORIGIN, createTemplate } from '@/server/templates/testing';

import type { CompiledTemplate } from './compile-template';
import { compileTemplate } from './compile-template';

/**
 * Compiles a template of "Mitglieder" with a subject, as a manual or an automatic occasion sends
 * it, without the unsubscribe link.
 *
 * @param subject The subject of the template.
 * @param trigger The trigger of the occasion.
 * @returns The compiled template.
 */
async function compiledFor(subject: string, trigger: OccasionTrigger): Promise<CompiledTemplate> {
	const db = await createTestDb();
	const { membersAreaId } = await setUpClub(db);
	const editor = await userWith(db, { [membersAreaId]: 'edit' });
	const { id } = await createTemplate(
		db,
		editor,
		membersAreaId,
		emptyTemplate({ name: 'Vorlage', subject }),
	);
	const template: TemplateRecord = await loadTemplate(db, id);
	return compileTemplate(db, template, { trigger, unsubscribe: false }, APP_ORIGIN);
}

describe(compileTemplate, () => {
	it.each(['manual', 'dateRule'] as const)(
		'refuses the invoice values for a %s occasion',
		async (trigger) => {
			const compiled = await compiledFor('Rechnung {{invoice.number}}', trigger);

			expect(compiled).toMatchObject({ mail: null, problem: 'invoiceValues' });
		},
	);

	it('refuses the occasion values for a manual occasion and allows them with a date rule', async () => {
		await expect(compiledFor('Zum {{occasion.years}}.', 'manual')).resolves.toMatchObject({
			mail: null,
			problem: 'occasionValues',
		});
		await expect(compiledFor('Zum {{occasion.years}}.', 'dateRule')).resolves.toMatchObject({
			problem: null,
		});
	});

	it.each(['manual', 'dateRule'] as const)(
		'compiles a template without group values for a %s occasion',
		async (trigger) => {
			const compiled = await compiledFor('Hallo {{contact.firstName}}', trigger);

			expect(compiled.problem).toBeNull();
			expect(compiled.mail?.slots).toStrictEqual([{ fallback: null, key: 'contact.firstName' }]);
		},
	);
});
