import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import { compileMail } from '@/mail/render/compile';
import type { CompiledMail, MailSource } from '@/mail/render/compile';

import { usesOccasionValues } from './occasion-slots';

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

describe(usesOccasionValues, () => {
	it('is true for a slot occasion.years in the subject', async () => {
		expect(usesOccasionValues(await compiledWith('{{occasion.years}}. Geburtstag'))).toBe(true);
	});

	it('is true for occasion.date', async () => {
		expect(usesOccasionValues(await compiledWith('Am {{occasion.date}}'))).toBe(true);
	});

	it('is false without an occasion slot', async () => {
		expect(usesOccasionValues(await compiledWith('Hallo {{contact.firstName}}'))).toBe(false);
	});
});
