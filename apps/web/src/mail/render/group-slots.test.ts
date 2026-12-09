import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import type { CompiledMail, MailSource } from '@/mail/render/compile';
import { compileMail } from '@/mail/render/compile';

import { usesGroupValues } from './group-slots';

const ORIGIN = 'https://verein.example.org';

/**
 * Compiles a mail with a subject.
 *
 * @param subject The subject.
 * @returns The compiled mail.
 */
async function compiledWith(subject: string): Promise<CompiledMail> {
	const mail: MailSource = {
		body: { blocks: [], kind: 'blocks', layout: { kind: 'standard' } },
		media: new Map(),
		preheader: '',
		subject,
	};
	const result = await compileMail(mail, DEFAULT_BRAND, ORIGIN);
	if (!result.ok) throw new Error('compile failed');
	return result.mail;
}

describe(usesGroupValues, () => {
	it('is true for a slot occasion.years in the subject', async () => {
		expect(usesGroupValues(await compiledWith('{{occasion.years}}. Geburtstag'), 'occasion')).toBe(
			true,
		);
	});

	it('is true for occasion.date', async () => {
		expect(usesGroupValues(await compiledWith('Am {{occasion.date}}'), 'occasion')).toBe(true);
	});

	it.each(['number', 'date', 'dueDate', 'amount', 'note'])(
		'is true for invoice.%s in the group invoice only',
		async (name) => {
			const mail = await compiledWith(`Beleg {{invoice.${name}}}`);

			expect(usesGroupValues(mail, 'invoice')).toBe(true);
			expect(usesGroupValues(mail, 'occasion')).toBe(false);
		},
	);

	it.each(['title', 'location', 'start', 'end'])(
		'is true for event.%s in the group event only',
		async (name) => {
			const mail = await compiledWith(`Termin {{event.${name}}}`);

			expect(usesGroupValues(mail, 'event')).toBe(true);
			expect(usesGroupValues(mail, 'invoice')).toBe(false);
			expect(usesGroupValues(mail, 'occasion')).toBe(false);
		},
	);

	it('is false without a slot of the group', async () => {
		const mail = await compiledWith('Hallo {{contact.firstName}} von {{brand.name}}');

		expect(usesGroupValues(mail, 'occasion')).toBe(false);
		expect(usesGroupValues(mail, 'invoice')).toBe(false);
		expect(usesGroupValues(mail, 'event')).toBe(false);
	});
});
