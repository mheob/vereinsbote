import type { LucideIcon } from 'lucide-react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useMemo, useState } from 'react';
import type { Selection } from 'react-aria-components';
import { Button, Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';

import { buttonClass } from '@/components/ui/button';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { ThemePreference } from '@/preferences/preferences';
import { parseTheme } from '@/preferences/preferences';

import { applyTheme, isSecurePage } from './apply-preferences';

const CHOICES: readonly Readonly<{
	icon: LucideIcon;
	id: ThemePreference;
	labelKey: MessageKey;
}>[] = [
	{ icon: Monitor, id: 'system', labelKey: 'frame.themeSystem' },
	{ icon: Sun, id: 'light', labelKey: 'frame.themeLight' },
	{ icon: Moon, id: 'dark', labelKey: 'frame.themeDark' },
];

const ICONS: Readonly<Record<ThemePreference, LucideIcon>> = {
	dark: Moon,
	light: Sun,
	system: Monitor,
};

export const menuPopoverClass =
	'min-w-48 rounded-control border border-line bg-surface p-1 shadow-card outline-none';

export const menuItemClass =
	'flex cursor-default items-center gap-2 rounded-md px-3 py-2 text-sm text-fg outline-none data-focused:bg-surface-muted';

/**
 * The theme switch of the top bar (Design 4): an icon button with a menu of three choices
 * (System, Hell, Dunkel), so „System“ stays choosable. A choice applies at once and is kept in
 * the `theme` cookie for the next pages.
 *
 * @param props The props.
 * @param props.current The theme the page was rendered with.
 * @returns The menu.
 */
export function ThemeMenu({ current }: Readonly<{ current: ThemePreference }>): ReactNode {
	const t = useT();
	const [theme, setTheme] = useState(current);
	const choose = useCallback((keys: Selection) => {
		if (keys === 'all') return;
		const [key] = keys;
		if (key === undefined) return;
		const choice = parseTheme(String(key));
		applyTheme(choice, document, isSecurePage());
		setTheme(choice);
	}, []);
	const Icon = ICONS[theme];
	const selected = useMemo(() => new Set([theme]), [theme]);
	return (
		<MenuTrigger>
			<Button aria-label={t('frame.theme')} className={buttonClass('icon')}>
				<Icon aria-hidden="true" className="size-5" />
			</Button>
			<Popover className={menuPopoverClass} placement="bottom end">
				<Menu
					aria-label={t('frame.theme')}
					className="outline-none"
					disallowEmptySelection
					onSelectionChange={choose}
					selectedKeys={selected}
					selectionMode="single"
				>
					{CHOICES.map((choice) => (
						<MenuItem className={menuItemClass} id={choice.id} key={choice.id}>
							{({ isSelected }) => (
								<>
									<choice.icon aria-hidden="true" className="size-4 text-fg-muted" />
									<span className="flex-1">{t(choice.labelKey)}</span>
									{isSelected ? <Check aria-hidden="true" className="size-4 text-brand" /> : null}
								</>
							)}
						</MenuItem>
					))}
				</Menu>
			</Popover>
		</MenuTrigger>
	);
}
