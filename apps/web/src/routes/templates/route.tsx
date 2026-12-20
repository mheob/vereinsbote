import { createFileRoute, Outlet } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { pageHead } from '@/i18n/page-title';

/**
 * The layout of the template pages. Without a session the server functions of the pages send the
 * visitor to the sign-in page; they check the rights themselves, since they are reachable
 * without these pages.
 */
export const Route = createFileRoute('/templates')({
	// Each page brings its frame (`Page`): the list and the new template at the standard width, the
	// editor wide.
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function TemplatesLayout(): ReactNode {
		return <Outlet />;
	},
	// Each page names itself; this title is the fallback.
	head: (context) => pageHead(context, 'templates.title'),
});
