import { describe, expect, it } from 'vite-plus/test';

import type { FrameInfo } from '@/server/frame';

import { orientation } from './orientation';
import { sidebarGroups } from './sidebar-model';

const GROUPS = sidebarGroups({
	admin: true,
	bounces: 0,
	contacts: true,
	importMembers: true,
	importPartners: true,
	occasions: true,
	sending: true,
	templates: true,
} satisfies FrameInfo['nav']);

describe(orientation, () => {
	it('names the administration and its page', () => {
		expect(orientation(GROUPS, '/admin/contact-settings')).toStrictEqual({
			entryKey: 'nav.adminContactSettings',
			groupKey: 'admin.navLabel',
		});
	});

	it('names the entry of a deeper page without a group', () => {
		expect(orientation(GROUPS, '/occasions/abc/send')).toStrictEqual({
			entryKey: 'nav.occasions',
			groupKey: null,
		});
	});

	it('takes the longest matching path', () => {
		expect(orientation(GROUPS, '/contacts/import/members')?.entryKey).toBe('nav.importMembers');
	});

	it('names the start page only on itself', () => {
		expect(orientation(GROUPS, '/')?.entryKey).toBe('nav.home');
		expect(orientation(GROUPS, '/contactsx')).toBeNull();
	});

	it('has nothing for a page outside the sidebar', () => {
		expect(orientation(GROUPS, '/login')).toBeNull();
	});
});
