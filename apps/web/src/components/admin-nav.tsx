import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { useT } from '@/i18n/use-t';

const linkClass =
	'font-semibold text-brand underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[current=page]:text-fg aria-[current=page]:no-underline';

/**
 * The links between the admin pages. The link of the current page is marked with
 * `aria-current="page"` (TanStack Router sets it). A print leaves it out.
 *
 * @returns The navigation.
 */
export function AdminNav(): ReactNode {
	const t = useT();
	return (
		<nav aria-label={t('admin.navLabel')} className="print:hidden">
			<ul className="flex gap-6">
				<li>
					<Link className={linkClass} to="/admin/users">
						{t('nav.adminUsers')}
					</Link>
				</li>
				<li>
					<Link className={linkClass} to="/admin/areas">
						{t('nav.adminAreas')}
					</Link>
				</li>
				<li>
					<Link className={linkClass} to="/admin/contact-settings">
						{t('nav.adminContactSettings')}
					</Link>
				</li>
				<li>
					<Link className={linkClass} to="/admin/layouts">
						{t('nav.adminLayouts')}
					</Link>
				</li>
				<li>
					<Link className={linkClass} to="/admin/sending">
						{t('nav.adminSending')}
					</Link>
				</li>
				<li>
					<Link className={linkClass} to="/admin/brand">
						{t('nav.adminBrand')}
					</Link>
				</li>
				<li>
					<Link className={linkClass} to="/admin/privacy">
						{t('nav.adminPrivacy')}
					</Link>
				</li>
			</ul>
		</nav>
	);
}
