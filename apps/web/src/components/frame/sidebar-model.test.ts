import { describe, expect, it } from 'vite-plus/test';

import type { FrameInfo } from '@/server/frame';

import { sidebarGroups } from './sidebar-model';

const EVERYTHING: FrameInfo['nav'] = {
	admin: true,
	bounces: 3,
	contacts: true,
	importMembers: true,
	importPartners: true,
	occasions: true,
	sending: true,
	templates: true,
};

const NOTHING: FrameInfo['nav'] = {
	admin: false,
	bounces: 0,
	contacts: false,
	importMembers: false,
	importPartners: false,
	occasions: false,
	sending: false,
	templates: false,
};

describe(sidebarGroups, () => {
	it('orders the main group as the pages are used', () => {
		const [main] = sidebarGroups(EVERYTHING);

		expect(main?.entries.map((entry) => entry.to)).toStrictEqual([
			'/',
			'/contacts',
			'/contacts/import/members',
			'/contacts/import/partners',
			'/occasions',
			'/sending',
			'/templates',
			'/images',
		]);
	});

	it('gives admins the administration as a group of its own', () => {
		const admin = sidebarGroups(EVERYTHING).find((group) => group.id === 'admin');

		expect(admin?.labelKey).toBe('admin.navLabel');
		expect(admin?.entries.map((entry) => entry.to)).toStrictEqual([
			'/admin/users',
			'/admin/areas',
			'/admin/contact-settings',
			'/admin/layouts',
			'/admin/sending',
			'/admin/brand',
			'/admin/privacy',
		]);
		expect(admin?.entries.map((entry) => entry.labelKey)).toContain('nav.adminSending');
	});

	it('shows only the start page without any access', () => {
		const groups = sidebarGroups(NOTHING);

		expect(groups.map((group) => group.id)).toStrictEqual(['main']);
		expect(groups[0]?.entries.map((entry) => entry.id)).toStrictEqual(['home']);
	});

	it('hangs the image library on the templates', () => {
		const ids = sidebarGroups({ ...NOTHING, templates: true })[0]?.entries.map((entry) => entry.id);

		expect(ids).toStrictEqual(['home', 'templates', 'images']);
	});

	it('carries the bounce marks at „Versand“ only', () => {
		const entries = sidebarGroups(EVERYTHING).flatMap((group) => group.entries);

		expect(
			entries.filter((entry) => entry.badge !== undefined).map((entry) => entry.id),
		).toStrictEqual(['sending']);
		expect(entries.find((entry) => entry.id === 'sending')?.badge).toBe(3);
	});
});
