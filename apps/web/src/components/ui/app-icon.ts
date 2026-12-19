import appIconUrl from '@/assets/app-icon.svg?url';

/**
 * The paths of the mark „Vereinsmarke“ in its 64 × 64 box: a postage stamp with a perforated edge
 * and the initials VB, drawn by `AppMark` (`app-logo.tsx`) and by `assets/app-icon.svg` (the test
 * checks that both draw these paths).
 */
export const MARK_PATHS = {
	b: 'M35.91 42.12 V21.88 H39.77 A4.88 4.88 0 0 1 39.77 31.63 H35.91 M35.91 31.63 H40.79 A5.24 5.24 0 0 1 40.79 42.12 H35.91',
	edge: 'M7.6 5 H11.4 A2.6 2.6 0 0 0 16.6 5 H20.4 A2.6 2.6 0 0 0 25.6 5 H29.4 A2.6 2.6 0 0 0 34.6 5 H38.4 A2.6 2.6 0 0 0 43.6 5 H47.4 A2.6 2.6 0 0 0 52.6 5 H56.4 A2.6 2.6 0 0 0 59 7.6 V11.4 A2.6 2.6 0 0 0 59 16.6 V20.4 A2.6 2.6 0 0 0 59 25.6 V29.4 A2.6 2.6 0 0 0 59 34.6 V38.4 A2.6 2.6 0 0 0 59 43.6 V47.4 A2.6 2.6 0 0 0 59 52.6 V56.4 A2.6 2.6 0 0 0 56.4 59 H52.6 A2.6 2.6 0 0 0 47.4 59 H43.6 A2.6 2.6 0 0 0 38.4 59 H34.6 A2.6 2.6 0 0 0 29.4 59 H25.6 A2.6 2.6 0 0 0 20.4 59 H16.6 A2.6 2.6 0 0 0 11.4 59 H7.6 A2.6 2.6 0 0 0 5 56.4 V52.6 A2.6 2.6 0 0 0 5 47.4 V43.6 A2.6 2.6 0 0 0 5 38.4 V34.6 A2.6 2.6 0 0 0 5 29.4 V25.6 A2.6 2.6 0 0 0 5 20.4 V16.6 A2.6 2.6 0 0 0 5 11.4 V7.6 A2.6 2.6 0 0 0 7.6 5 Z',
	v: 'M17.97 21.88 L23.03 42.12 L28.09 21.88',
} as const;

/** The tab icon of every page: the mark, which follows the light or dark mode of the system. */
export const APP_ICON_LINK = { href: appIconUrl, rel: 'icon', type: 'image/svg+xml' } as const;
