import { createFileRoute, Outlet } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { pageHead } from '@/i18n/page-title';

/**
 * The layout of the occasion pages. Without a session the server functions of the pages send the
 * visitor to the sign-in page; they check the rights themselves, since they are reachable
 * without these pages.
 */
export const Route = createFileRoute('/occasions')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function OccasionsLayout(): ReactNode {
		// Every page of the area brings its own `Page`.
		return <Outlet />;
	},
	// Each page names itself; this title is the fallback.
	head: (context) => pageHead(context, 'occasions.title'),
});
