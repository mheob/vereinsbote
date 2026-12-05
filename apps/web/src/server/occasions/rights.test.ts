import { describe, expect, it } from 'vite-plus/test';

import type { AccessLevel } from '@/server/permissions/levels';
import type { Principal } from '@/server/permissions/principal';

import { levelToChange, occasionRights, withChangeRights } from './rights';

const AREA = '00000000-0000-4000-8000-000000000001';
const OTHER_AREA = '00000000-0000-4000-8000-000000000002';
const RULE = {
	field: 'birthDate',
	group: null,
	sendTime: '08:00',
	start: null,
	step: null,
	values: [18],
} as const;

/**
 * A user with a level in the area, or none.
 *
 * @param level The level, or null for no access.
 * @returns The principal.
 */
function user(level: AccessLevel | null): Principal {
	return {
		areas: new Map(level === null ? [] : [[AREA, level]]),
		isAdmin: true,
		userId: 'user-1',
	};
}

const manual = {
	activeSince: null,
	archivedAt: null,
	areaId: AREA,
	dateRule: null,
	trigger: 'manual',
} as const;
const invoice = { ...manual, trigger: 'invoice' } as const;
const off = { ...manual, dateRule: RULE, trigger: 'dateRule' } as const;
const on = { ...off, activeSince: '2027-03-01' };
const archived = { ...off, archivedAt: new Date('2027-04-01T00:00:00Z') };

describe(levelToChange, () => {
	it('needs edit while the occasion is off and send while it is on', () => {
		expect(levelToChange({ activeSince: null })).toBe('edit');
		expect(levelToChange({ activeSince: '2027-03-01' })).toBe('send');
	});
});

describe(occasionRights, () => {
	it('lets edit change a manual or switched-off occasion, but not send or switch', () => {
		const editor = {
			canEdit: true,
			canSend: false,
			canSendInvoices: false,
			canSwitch: false,
			needsSend: false,
		};

		expect(occasionRights(user('edit'), manual)).toStrictEqual(editor);
		expect(occasionRights(user('edit'), off)).toStrictEqual(editor);
	});

	it('needs send to change a switched-on occasion and tells an editor so', () => {
		expect(occasionRights(user('edit'), on)).toStrictEqual({
			canEdit: false,
			canSend: false,
			canSendInvoices: false,
			canSwitch: false,
			needsSend: true,
		});
		expect(occasionRights(user('send'), on).canEdit).toBe(true);
	});

	it('gives send the send flow of a manual occasion and the switch of a date rule', () => {
		expect(occasionRights(user('send'), manual)).toStrictEqual({
			canEdit: true,
			canSend: true,
			canSendInvoices: false,
			canSwitch: false,
			needsSend: false,
		});
		expect(occasionRights(user('send'), on)).toStrictEqual({
			canEdit: true,
			canSend: false,
			canSendInvoices: false,
			canSwitch: true,
			needsSend: false,
		});
	});

	it('gives send the invoice flow of an invoice occasion, but no send flow or switch', () => {
		expect(occasionRights(user('send'), invoice)).toStrictEqual({
			canEdit: true,
			canSend: false,
			canSendInvoices: true,
			canSwitch: false,
			needsSend: false,
		});
		expect(occasionRights(user('edit'), invoice)).toStrictEqual({
			canEdit: true,
			canSend: false,
			canSendInvoices: false,
			canSwitch: false,
			needsSend: false,
		});
	});

	it('gives nothing for an archived occasion, to read and without access', () => {
		const nothing = {
			canEdit: false,
			canSend: false,
			canSendInvoices: false,
			canSwitch: false,
			needsSend: false,
		};

		expect(occasionRights(user('send'), archived)).toStrictEqual(nothing);
		expect(occasionRights(user('edit'), { ...on, archivedAt: archived.archivedAt })).toStrictEqual(
			nothing,
		);
		expect(occasionRights(user('read'), on)).toStrictEqual(nothing);
		// The admin role alone gives no area access.
		expect(occasionRights(user(null), manual)).toStrictEqual(nothing);
	});
});

describe(withChangeRights, () => {
	it('marks each listed occasion the user may change and remove', () => {
		const listed = [
			{ ...manual, id: 'manual' },
			{ ...on, id: 'on' },
			{ ...archived, id: 'archived' },
			{ ...manual, areaId: OTHER_AREA, id: 'elsewhere' },
		];

		expect(
			withChangeRights(user('edit'), listed).map(({ canChange, id }) => [id, canChange]),
		).toStrictEqual([
			['manual', true],
			['on', false],
			['archived', false],
			['elsewhere', false],
		]);
		expect(
			withChangeRights(user('send'), listed).map(({ canChange, id }) => [id, canChange]),
		).toStrictEqual([
			['manual', true],
			['on', true],
			['archived', false],
			['elsewhere', false],
		]);
	});

	it('keeps the occasion as it is', () => {
		const [marked] = withChangeRights(user('edit'), [{ ...manual, id: 'manual' }]);

		expect(marked).toStrictEqual({ ...manual, canChange: true, id: 'manual' });
	});
});
