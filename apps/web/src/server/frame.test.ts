import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { recordBounce } from '@/server/bounces/bounces';
import { setUpSentWave } from '@/server/bounces/testing';
import { recordConfirmedImport } from '@/server/contacts/import-state';
import { setUpClub, userWith } from '@/server/contacts/testing';
import { mailConnections } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { graphConnection } from '@/server/sending/testing';

import { loadFrameInfo } from './frame';

const NOW = new Date('2026-11-24T10:00:00Z');
const DAY_MS = 86_400_000;

describe(loadFrameInfo, () => {
	it('links contacts for any area, imports for the kind area and admin pages for admins', async () => {
		const db = await createTestDb();
		const { admin, partnersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [partnersAreaId]: 'edit' });

		await expect(loadFrameInfo(db, editor, NOW)).resolves.toMatchObject({
			nav: {
				admin: false,
				bounces: 0,
				contacts: true,
				importMembers: false,
				importPartners: true,
				occasions: true,
				sending: true,
				templates: true,
			},
		});

		const outsider = await userWith(db, {});

		await expect(loadFrameInfo(db, outsider, NOW)).resolves.toStrictEqual({
			nav: {
				admin: false,
				bounces: 0,
				contacts: false,
				importMembers: false,
				importPartners: false,
				occasions: false,
				sending: false,
				templates: false,
			},
			notice: null,
		});
		// The setup gave the admin `edit` in the members area.
		await expect(loadFrameInfo(db, admin, NOW)).resolves.toMatchObject({
			nav: {
				admin: true,
				bounces: 0,
				contacts: true,
				importMembers: true,
				importPartners: false,
				occasions: true,
				sending: true,
				templates: true,
			},
		});
	});

	it('shows the first-import notice to members-area readers and admins only', async () => {
		const db = await createTestDb();
		const { membersAreaId, partnersAreaId } = await setUpClub(db);
		const reader = await userWith(db, { [membersAreaId]: 'read' });

		await expect(loadFrameInfo(db, reader, NOW)).resolves.toMatchObject({
			notice: { canImport: false, kind: 'firstImport' },
		});

		const adminWithoutArea = await userWith(db, {}, { isAdmin: true });

		await expect(loadFrameInfo(db, adminWithoutArea, NOW)).resolves.toMatchObject({
			notice: { canImport: false, kind: 'firstImport' },
		});

		const finance = await userWith(db, { [partnersAreaId]: 'edit' });
		const financeInfo = await loadFrameInfo(db, finance, NOW);

		expect(financeInfo.notice).toBeNull();

		const editor = await userWith(db, { [membersAreaId]: 'edit' });

		await expect(loadFrameInfo(db, editor, NOW)).resolves.toMatchObject({
			notice: { canImport: true, kind: 'firstImport' },
		});
	});

	it('shows the stale notice after the deadline', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		const at = new Date(NOW.getTime() - 63 * DAY_MS);
		await recordConfirmedImport(db, 'member', { at, mapping: null });
		const reader = await userWith(db, { [membersAreaId]: 'read' });

		await expect(loadFrameInfo(db, reader, NOW)).resolves.toStrictEqual({
			nav: {
				admin: false,
				bounces: 0,
				contacts: true,
				importMembers: false,
				importPartners: false,
				occasions: true,
				sending: true,
				templates: true,
			},
			notice: { canImport: false, kind: 'stale', lastImportAt: at.toISOString(), weeks: 8 },
		});

		const fresh = await loadFrameInfo(db, reader, new Date(at.getTime() + DAY_MS));

		expect(fresh.notice).toBeNull();
	});

	it('loads no sending state for admins: the dashboard shows the system sender and the connections', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const connectionId = await graphConnection(db, admin);
		// No system sender, a secret about to expire and a disturbed connection.
		await db
			.update(mailConnections)
			.set({
				disturbedCode: 'graph.unauthorized',
				disturbedSince: NOW,
				secretExpiresOn: '2026-12-20',
			})
			.where(eq(mailConnections.id, connectionId));
		const frame = await loadFrameInfo(db, admin, NOW);

		expect(Object.keys(frame).toSorted()).toStrictEqual(['nav', 'notice']);
	});

	it('shows the bounce marks of the areas the user reads at „Versand“', async () => {
		const sent = await setUpSentWave();
		const { admin, db, membersAreaId, partnersAreaId } = sent.club;
		await recordBounce(db, {
			at: NOW,
			entry: { messageId: sent.family.messageId },
			hard: true,
			source: 'graph',
		});
		const reader = await userWith(db, { [membersAreaId]: 'read' });
		const finance = await userWith(db, { [partnersAreaId]: 'read' });

		await expect(loadFrameInfo(db, reader, NOW)).resolves.toMatchObject({
			nav: { bounces: 2, sending: true },
		});
		await expect(loadFrameInfo(db, finance, NOW)).resolves.toMatchObject({
			nav: { bounces: 0, sending: true },
		});
		// The setup gave the admin `edit` in the members area; the admin role alone gives nothing.
		await expect(loadFrameInfo(db, admin, NOW)).resolves.toMatchObject({ nav: { bounces: 2 } });

		const adminWithoutArea = await userWith(db, {}, { isAdmin: true });

		await expect(loadFrameInfo(db, adminWithoutArea, NOW)).resolves.toMatchObject({
			nav: { bounces: 0, sending: false },
		});
	});
});
