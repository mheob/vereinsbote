import { LogOut, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useState, useTransition } from 'react';
import {
	Button,
	Header,
	Menu,
	MenuItem,
	MenuSection,
	MenuTrigger,
	Popover,
} from 'react-aria-components';

import { requestSignOut } from '@/components/sign-out';
import { useHydrated } from '@/components/use-hydrated';
import { useT } from '@/i18n/use-t';
import { LOGIN_PATH } from '@/paths';

import { initials } from './initials';
import { menuItemClass, menuPopoverClass } from './theme-menu';

const AVATAR =
	'flex size-9 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-pending:opacity-70';

/**
 * The user menu of the top bar: an avatar with the user's initials, a menu with the name and
 * „Abmelden“. Signing out ends the session, then loads the sign-in page, which also drops every
 * page state of the signed-in user. Until the page is hydrated the avatar is pending and does
 * nothing. A failure is announced next to it and the user stays where they are.
 *
 * @param props The props.
 * @param props.userName The signed-in user's name.
 * @returns The menu with its alert.
 */
export function UserMenu({ userName }: Readonly<{ userName: string }>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const [failed, setFailed] = useState(false);
	const [isPending, startPending] = useTransition();
	const signOut = useCallback(() => {
		startPending(async () => {
			setFailed(false);
			if (await requestSignOut()) {
				globalThis.location.assign(LOGIN_PATH);
				return;
			}
			setFailed(true);
		});
	}, []);
	const letters = initials(userName);
	return (
		<div className="flex items-center gap-2">
			{failed ? (
				<p className="text-sm text-danger" role="alert">
					{t('auth.requestFailed')}
				</p>
			) : null}
			<MenuTrigger>
				<Button
					aria-label={t('frame.userMenu')}
					className={AVATAR}
					isPending={!hydrated || isPending}
				>
					{letters === '' ? (
						<User aria-hidden="true" className="size-5" />
					) : (
						<span aria-hidden="true">{letters}</span>
					)}
				</Button>
				<Popover className={menuPopoverClass} placement="bottom end">
					<Menu aria-label={t('frame.userMenu')} className="outline-none" onAction={signOut}>
						<MenuSection>
							<Header className="truncate border-b border-line px-3 pt-1 pb-2 text-sm font-semibold">
								{userName}
							</Header>
							<MenuItem className={`${menuItemClass} mt-1`} id="signOut">
								<LogOut aria-hidden="true" className="size-4 text-fg-muted" />
								{t('auth.signOut')}
							</MenuItem>
						</MenuSection>
					</Menu>
				</Popover>
			</MenuTrigger>
		</div>
	);
}
