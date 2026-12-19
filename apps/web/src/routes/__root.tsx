import { createRootRoute, HeadContent, Scripts, useMatch, useRouter } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback } from 'react';
import { I18nProvider, RouterProvider } from 'react-aria-components';
import { z } from 'zod';

import { ErrorReporterMount } from '@/components/monitoring/error-reporter-mount';
import { PageFrame } from '@/components/page-frame';
import { APP_ICON_LINK } from '@/components/ui/app-icon';
import type { Locale } from '@/i18n/locale';
import { DEFAULT_LOCALE, intlLocale } from '@/i18n/locale';
import { pageHead } from '@/i18n/page-title';
import { LocaleProvider } from '@/i18n/use-t';
import { isUnsubscribePath } from '@/paths';
import type { SidebarState, ThemePreference } from '@/preferences/preferences';
import type { FrameInfo } from '@/server/frame';

import appCss from '@/styles.css?url';

/** Whether the frame is a user's: false for a public page of the recipients of a mail. */
const frameRequest = z.object({ withSession: z.boolean() });

/**
 * What the frame of every page needs from the server: the language of the request (the `locale`
 * cookie, then `Accept-Language`, then German), the theme and the state of the sidebar (the
 * `theme` and `sidebar` cookies), whether it has a valid session and the user's name, for the user
 * menu, and for a signed-in user the navigation and the notice about the member data
 * (`loadFrameInfo`). A failed check counts as signed out and is logged by code: the pages check the session themselves, so the
 * frame should not turn every page into an error page. A public page for the recipients of a mail
 * (an unsubscribe link) reads no session: its frame has the language and the look only. The server
 * modules are imported inside the handler, so they stay out of the client bundle.
 */
const loadFrame = createServerFn({ method: 'GET' })
	.validator(frameRequest)
	.handler(
		async ({
			data,
		}): Promise<{
			frame: FrameInfo | null;
			locale: Locale;
			reportErrors: boolean;
			sidebar: SidebarState;
			signedIn: boolean;
			theme: ThemePreference;
			userName: string | null;
		}> => {
			const [
				{ getRequest },
				{ getRequestLocale },
				{ getRequestPreferences },
				{ getAppContext, getAppServices },
				{ getSessionUser },
				{ loadPrincipal },
				{ loadFrameInfo },
				{ errorLabelWithCause },
				{ reportError },
				{ readReportErrors },
			] = await Promise.all([
				import('@tanstack/react-start/server'),
				import('@/server/i18n/request-locale'),
				import('@/server/request-preferences'),
				import('@/platform/context'),
				import('@/server/auth/session'),
				import('@/server/permissions/principal'),
				import('@/server/frame'),
				import('@/server/error-label'),
				import('@/server/monitoring/report'),
				import('@/server/monitoring/read-report-errors'),
			]);
			const { headers } = getRequest();
			// Locale, theme and sidebar come from the request alone, also without a session.
			const base = { locale: getRequestLocale(headers), ...getRequestPreferences(headers) };
			// A flag only, never the DSN. `getAppServices` opens storage but no database on Cloudflare;
			// a failing read means "no", so the frame (and the login page) stays up.
			const reportErrors = await readReportErrors(getAppServices);
			const signedOut = { ...base, frame: null, reportErrors, signedIn: false, userName: null };
			if (!data.withSession) return signedOut;
			try {
				const { auth, db } = await getAppContext();
				const user = await getSessionUser(auth, db, headers);
				if (user === null) return signedOut;
				const principal = await loadPrincipal(db, user.id);
				const frame = principal === null ? null : await loadFrameInfo(db, principal, new Date());
				return { ...base, frame, reportErrors, signedIn: true, userName: user.name };
			} catch (error) {
				reportError('frame check failed', error, errorLabelWithCause(error));
				return signedOut;
			}
		},
	);

export const Route = createRootRoute({
	head: (context) => ({
		links: [{ href: appCss, rel: 'stylesheet' }, APP_ICON_LINK],
		meta: [
			// oxlint-disable-next-line unicorn/text-encoding-identifier-case -- HTML only allows the label "utf-8".
			{ charSet: 'utf-8' },
			{ content: 'width=device-width, initial-scale=1', name: 'viewport' },
			// The app's name; pages name themselves, and so do the error and not-found pages.
			...pageHead(context, null).meta,
		],
	}),
	// Loader data is part of the SSR payload, so hydration renders what the server resolved.
	// The parameter is annotated: inferring it from the route tree would make the loader's data
	// depend on itself.
	loader: async ({ location }: Readonly<{ location: Readonly<{ pathname: string }> }>) =>
		loadFrame({ data: { withSession: !isUnsubscribePath(location.pathname) } }),
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above; ReactNode cannot be made deeply readonly
	shellComponent: function RootShell({ children }: Readonly<{ children: ReactNode }>): ReactNode {
		// Without loader data (the root loader failed) the error page still renders, in German.
		const data = useMatch({ from: '__root__', select: (match) => match.loaderData });
		const locale = data?.locale ?? DEFAULT_LOCALE;
		const theme = data?.theme ?? 'system';
		const router = useRouter();
		// React Aria's links (such as the tabs of the contact list) navigate through the router, so
		// they keep the document and its frame like the router's own links.
		const navigate = useCallback(
			(href: string) => {
				// oxlint-disable-next-line no-void -- the router shows its own error page, the promise never matters
				void router.navigate({ href });
			},
			[router],
		);
		return (
			// The server renders the chosen theme; `system` leaves it to `prefers-color-scheme`.
			<html data-theme={theme === 'system' ? undefined : theme} lang={locale}>
				<head>
					<HeadContent />
				</head>
				<body>
					<LocaleProvider locale={locale}>
						{/* React Aria's dates, numbers and own texts follow the page's language, not the
						    browser's, in the server render as well. */}
						<I18nProvider locale={intlLocale(locale)}>
							<RouterProvider navigate={navigate}>
								<PageFrame
									frame={data?.frame ?? null}
									sidebar={data?.sidebar ?? 'expanded'}
									signedIn={data?.signedIn ?? false}
									theme={theme}
									userName={data?.userName ?? null}
								>
									{children}
								</PageFrame>
							</RouterProvider>
						</I18nProvider>
					</LocaleProvider>
					<ErrorReporterMount enabled={data?.reportErrors ?? false} />
					<Scripts />
				</body>
			</html>
		);
	},
	// Resolved once per document: client navigation keeps the frame's data instead of asking the
	// server on every navigation (on Cloudflare, each call opens a database pool). Whatever changes
	// it loads a new document: the language switcher and Sign out reload the page, sign-in links
	// and Microsoft end on a new page, and the redirects of the setup's sign-in and of a missing
	// session (`requireRequestPrincipal`) reload the document (`reloadDocument`). A mutation's
	// `router.invalidate()` asks again. Protected pages still check the session on the server.
	staleTime: Number.POSITIVE_INFINITY,
});
