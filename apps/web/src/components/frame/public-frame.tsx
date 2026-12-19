import { Send } from 'lucide-react';
import type { ReactNode } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { useT } from '@/i18n/use-t';
import type { ThemePreference } from '@/preferences/preferences';

import { ThemeMenu } from './theme-menu';
import { UserMenu } from './user-menu';

/**
 * The frame of a page without the navigation (Design 4): the public pages (sign-in, setup,
 * unsubscribe, error pages) and a signed-in user the server found no access for. Language and
 * theme at the top right, the user menu for a signed-in user; the page puts itself on a
 * `PublicCard`.
 *
 * @param props The props.
 * @param props.children The page.
 * @param props.theme The theme the server rendered.
 * @param props.userName The user's name when signed in, else null.
 * @returns The frame.
 */
export function PublicFrame({
	children,
	theme,
	userName,
}: Readonly<{ children: ReactNode; theme: ThemePreference; userName: string | null }>): ReactNode {
	return (
		<>
			<header className="flex items-center justify-end gap-2 p-4 print:hidden">
				<LanguageSwitcher />
				<ThemeMenu current={theme} />
				{userName === null ? null : <UserMenu userName={userName} />}
			</header>
			<main id="main-content">{children}</main>
		</>
	);
}

/**
 * The card a public page stands on: centred, under the app's name, with the page's heading and
 * content inside. The error pages use it in either frame.
 *
 * @param props The props.
 * @param props.children The page's heading and content.
 * @returns The card.
 */
export function PublicCard({ children }: Readonly<{ children: ReactNode }>): ReactNode {
	const t = useT();
	return (
		<div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-8 sm:py-12 print:max-w-none print:p-0">
			<div className="flex items-center justify-center gap-3 print:hidden">
				<span className="flex size-9 items-center justify-center rounded-control bg-brand text-on-brand">
					<Send aria-hidden="true" className="size-5" />
				</span>
				<span className="text-xl font-bold tracking-tight">{t('app.name')}</span>
			</div>
			<div className="flex flex-col gap-6 rounded-card border border-line bg-surface p-6 shadow-card sm:p-8 print:border-0 print:p-0 print:shadow-none">
				{children}
			</div>
		</div>
	);
}
