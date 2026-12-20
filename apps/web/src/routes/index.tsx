import { createFileRoute, Link, useLoaderData, useRouter } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useMemo } from 'react';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { AreaSection } from '@/components/dashboard/area-section';
import { OperationsSection } from '@/components/dashboard/operations-section';
import { buttonClass } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { Page, PageHeader } from '@/components/ui/page';
import { LEVEL_MESSAGES } from '@/i18n/levels';
import { pageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

/**
 * The dashboard (Design 10): the areas the signed-in user has a level in, by name; for admins the
 * operations section (`operationsOverview` refuses anybody else); and a section per area the user
 * reads (`areaDashboards`; none for the admin role alone). `now` is the instant the data was read
 * at, so the server and the browser judge the ages alike. Without a session the visitor goes to
 * the sign-in page. Server modules are imported inside the handler, so they stay out of the client
 * bundle.
 */
const loadHome = createServerFn({ method: 'GET' }).handler(async () => {
	const [
		{ requireRequestPrincipal },
		{ listAreas },
		{ getBrand },
		{ operationsOverview },
		{ areaDashboards },
	] = await Promise.all([
		import('@/platform/request-principal'),
		import('@/server/areas/areas'),
		import('@/server/brand/brand'),
		import('@/server/dashboard/operations'),
		import('@/server/dashboard/areas'),
	]);
	const { context, principal } = await requireRequestPrincipal();
	const { db, env } = context;
	const now = new Date();
	const areas = await listAreas(db, principal);
	// Admins are offered to set the brand up until it was saved once (design 7).
	const brand = principal.isAdmin ? await getBrand(db) : null;
	const brandSetup = brand !== null && !brand.configured;
	const operations = principal.isAdmin ? await operationsOverview(db, principal, env, now) : null;
	const dashboards = await areaDashboards(db, principal, now);
	return {
		areas: areas.flatMap(({ id, level, name }) => (level === null ? [] : [{ id, level, name }])),
		brandSetup,
		dashboards,
		now,
		operations,
	};
});

export const Route = createFileRoute('/')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function HomePage(): ReactNode {
		const t = useT();
		const router = useRouter();
		const { areas, brandSetup, dashboards, now, operations } = useLoaderData({ from: '/' });
		const [announcement, announce] = useAnnouncer();
		// Before the first member import the page says so, to readers of the members area and to
		// admins (design 11), with the link to the import for those who may import. The notice
		// comes with the page frame (`loadFrameInfo`); admins find it among the imports.
		const notice = useLoaderData({ from: '__root__', select: (root) => root.frame?.notice });
		const canImportMembers = useLoaderData({
			from: '__root__',
			select: (root) => root.frame?.nav.importMembers === true,
		});
		const levels = useMemo(() => new Map(areas.map(({ id, level }) => [id, level])), [areas]);
		// A stop or a release loads this page's data anew, not the frame's: the navigation stays.
		const reload = useCallback(async () => {
			await router.invalidate({ filter: (match) => match.routeId === '/' });
		}, [router]);
		return (
			<Page>
				<PageHeader title={t('home.title')} />
				<Announcements announcement={announcement} />
				{operations === null ? null : (
					<OperationsSection
						brandSetup={brandSetup}
						canImportMembers={canImportMembers}
						now={now}
						operations={operations}
					/>
				)}
				{operations === null && notice?.kind === 'firstImport' ? (
					<Notice tone="info">
						<p>{t('home.firstImport')}</p>
						{notice.canImport ? (
							<Link
								className={`mt-2 inline-block ${buttonClass('secondary', 'sm')}`}
								to="/contacts/import/members"
							>
								{t('home.startFirstImport')}
							</Link>
						) : null}
					</Notice>
				) : null}
				{dashboards.length === 0 ? <EmptyState>{t('home.noAreas')}</EmptyState> : null}
				{dashboards.map((dashboard) => {
					const level = levels.get(dashboard.areaId);
					const heading =
						level === undefined
							? dashboard.name
							: t('home.areaLevel', { area: dashboard.name, level: t(LEVEL_MESSAGES[level]) });
					return (
						<AreaSection
							announce={announce}
							dashboard={dashboard}
							heading={heading}
							key={dashboard.areaId}
							onChanged={reload}
						/>
					);
				})}
			</Page>
		);
	},
	// A fresh dashboard on every visit.
	gcTime: 0,
	head: (context) => pageHead(context, 'home.title'),
	loader: async () => loadHome(),
});
