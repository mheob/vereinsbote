import { describe, expect, it } from 'vite-plus/test';

import { emptyTemplate, starterTemplate } from '@/mail/starters/starters';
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

	it('allows the invoice values for an invoice occasion', async () => {
		const compiled = await compiledFor('Rechnung {{invoice.number}}', 'invoice');

		expect(compiled.problem).toBeNull();
		expect(compiled.mail).not.toBeNull();
	});

	it('refuses the occasion values for an invoice occasion', async () => {
		await expect(compiledFor('Am {{occasion.date}}', 'invoice')).resolves.toMatchObject({
			mail: null,
			problem: 'occasionValues',
		});
	});

	it('compiles the starter Rechnung for an invoice occasion without a problem', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [membersAreaId]: 'edit' });
		const { defaultName, defaultSubject, ...rest } = starterTemplate('invoice');
		const { id } = await createTemplate(db, editor, membersAreaId, {
			...rest,
			name: defaultName,
			subject: defaultSubject,
		});
		const template: TemplateRecord = await loadTemplate(db, id);
		const compiled = await compileTemplate(
			db,
			template,
			{ trigger: 'invoice', unsubscribe: false },
			APP_ORIGIN,
		);

		expect(compiled.problem).toBeNull();
	});

	it('refuses the occasion values for a manual occasion and allows them with a date rule', async () => {
		await expect(compiledFor('Zum {{occasion.years}}.', 'manual')).resolves.toMatchObject({
			mail: null,
			problem: 'occasionValues',
		});
		await expect(compiledFor('Zum {{occasion.years}}.', 'dateRule')).resolves.toMatchObject({
			problem: null,
		});
	});

	it.each(['manual', 'dateRule', 'invoice'] as const)(
		'compiles a template without group values for a %s occasion',
		async (trigger) => {
			const compiled = await compiledFor('Hallo {{contact.firstName}}', trigger);

			expect(compiled.problem).toBeNull();
			expect(compiled.mail?.slots).toStrictEqual([{ fallback: null, key: 'contact.firstName' }]);
		},
	);
});
