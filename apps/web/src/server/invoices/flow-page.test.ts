import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { insertContact, userWith } from '@/server/contacts/testing';
import { occasions } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import { insertOccasion } from '@/server/occasions/testing';
import { testEnv } from '@/server/sending/testing';
import { getTemplate } from '@/server/templates/templates';
import { saveTemplate } from '@/server/templates/testing';

import { invoicePartner, loadInvoiceFlowPage } from './flow-page';
import type { InvoiceClub } from './testing';
import {
	insertInvoicePartner,
	setUpInvoiceClub,
	uploadInvoicePdf,
	useInvoiceStarter,
} from './testing';

/**
 * Gives the occasion's template another subject.
 *
 * @param c The club.
 * @param subject The subject, with placeholders.
 */
async function setSubject(c: InvoiceClub, subject: string): Promise<void> {
	const [occasion] = await c.db.select().from(occasions).where(eq(occasions.id, c.occasionId));
	const template = await getTemplate(c.db, c.editor, occasion?.templateId ?? '');
	const { body, name, preheader, salutationForm, salutationTexts } = template;
	await saveTemplate(
		c.db,
		c.editor,
		template.id,
		{ body, name, preheader, salutationForm, salutationTexts, subject },
		template.version,
	);
}

describe(loadInvoiceFlowPage, () => {
	it('loads the occasion, its template, the required values and the flow key', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		await useInvoiceStarter(c);
		const page = await loadInvoiceFlowPage(c.db, c.sender, c.occasionId, testEnv());

		expect(page.occasion).toMatchObject({
			areaId: c.partnersAreaId,
			documentType: 'invoice',
			id: c.occasionId,
			name: 'Rechnungen',
		});
		expect(page).toMatchObject({
			appOrigin: 'https://bote.example.org',
			mayCreatePartner: true,
			ownFreeFileIds: [],
			problem: null,
			requiredKeys: ['invoice.amount', 'invoice.date', 'invoice.dueDate', 'invoice.number'],
			sender: { provider: 'graph' },
		});
		expect(page.requestId).toMatch(/^[\da-f-]{36}$/u);

		const again = await loadInvoiceFlowPage(c.db, c.sender, c.occasionId, testEnv());

		expect(again.requestId).toBe(page.requestId);
	});

	it('shows a problem of the template before anything is uploaded', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		await setSubject(c, 'Rechnung vom {{occasion.date}}');
		const page = await loadInvoiceFlowPage(c.db, c.sender, c.occasionId, testEnv());

		expect(page.problem).toBe('occasionValues');
		expect(page.requiredKeys).toStrictEqual([]);
	});

	it('hands the ids of the free files of the user only', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const colleague = await userWith(c.db, { [c.partnersAreaId]: 'send' });
		const a = await uploadInvoicePdf(c.db, c.sender, c.occasionId, { name: 'a.pdf' });
		const b = await uploadInvoicePdf(c.db, c.sender, c.occasionId, { name: 'b.pdf' });
		await uploadInvoicePdf(c.db, colleague, c.occasionId, { name: 'c.pdf' });
		const page = await loadInvoiceFlowPage(c.db, c.sender, c.occasionId, testEnv());

		expect([...page.ownFreeFileIds].toSorted()).toStrictEqual([a, b].toSorted());
	});

	it('says when the user may not create partners', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const occasionId = await insertOccasion(c.db, c.admin, c.membersAreaId, 'Beiträge', {
			documentType: 'invoice',
		});
		const member = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const page = await loadInvoiceFlowPage(c.db, member, occasionId, testEnv());

		expect(page.mayCreatePartner).toBe(false);
	});

	it('refuses a manual occasion as not found', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const manual = await insertOccasion(c.db, c.admin, c.partnersAreaId, 'Rundschreiben');

		await expect(loadInvoiceFlowPage(c.db, c.sender, manual, testEnv())).rejects.toThrow(
			OccasionNotFoundError,
		);
	});
});

describe(invoicePartner, () => {
	it('gives the partner with the values the preview shows', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const contactId = await insertInvoicePartner(c.db, 'K-7');
		const found = await invoicePartner(c.db, c.sender, c.occasionId, contactId);

		expect(found?.partner).toMatchObject({ contactId, customerNumber: 'K-7' });
		expect(found?.values['contact.organization']).toBe('Firma K-7');
	});

	it('gives nothing for a member or a contact that is gone', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const member = await insertContact(c.db, { kind: 'member' });

		await expect(invoicePartner(c.db, c.sender, c.occasionId, member)).resolves.toBeNull();

		const gone = '4f8e2d1c-3b5a-4c6d-8e9f-0a1b2c3d4e5f';

		await expect(invoicePartner(c.db, c.sender, c.occasionId, gone)).resolves.toBeNull();
	});
});
