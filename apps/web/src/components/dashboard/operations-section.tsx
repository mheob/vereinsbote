import { Link } from '@tanstack/react-router';
import { Activity, Inbox, PlugZap, Upload } from 'lucide-react';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { buttonClass } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { useLocale, useT } from '@/i18n/use-t';
import type { OperationsOverview } from '@/server/dashboard/operations';

import { DashboardPart, LineList, PARTS_GRID } from './dashboard-parts';
import { importLines, lastRunText, outboxLines, tickDisturbanceText } from './dashboard-texts';

/**
 * The last run of the tick (Design 10.1): its age and instant, a disturbance when it is older than
 * an hour or never ran, the steps that failed, and a hint on the heartbeat URL while none is set.
 *
 * @param props The props.
 * @param props.heartbeat Whether a heartbeat URL is set.
 * @param props.lastTick The last run.
 * @param props.now The instant the page was loaded at.
 * @returns The part.
 */
function TickPart({
	heartbeat,
	lastTick,
	now,
}: Readonly<{
	heartbeat: boolean;
	lastTick: OperationsOverview['lastTick'];
	now: Date;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const disturbance = tickDisturbanceText(lastTick, locale);
	return (
		<DashboardPart heading={t('dashboard.tick.heading')} icon={Activity}>
			<p>{lastRunText(lastTick, now, locale)}</p>
			{disturbance === null ? null : (
				<Notice tone="danger">
					<p className="font-semibold">{disturbance}</p>
				</Notice>
			)}
			{lastTick.failedSteps.length === 0 ? null : (
				<div className="flex flex-col gap-1">
					<p>{t('dashboard.tick.failedSteps')}</p>
					<ul className="flex list-disc flex-col gap-1 pl-6">
						{lastTick.failedSteps.map((step) => (
							<li key={step}>
								<code>{step}</code>
							</li>
						))}
					</ul>
				</div>
			)}
			{heartbeat ? null : <p className="max-w-2xl">{t('dashboard.tick.noHeartbeat')}</p>}
		</DashboardPart>
	);
}

/**
 * The state of the connections (Design 10.1): a disturbed one and a secret about to expire, as
 * the start page told them before, with the link to the connections and senders.
 *
 * @param props The props.
 * @param props.sending A disturbance or an expiring secret; null when all is well.
 * @returns The part.
 */
function ConnectionsPart({
	sending,
}: Readonly<{ sending: OperationsOverview['sending'] }>): ReactNode {
	const t = useT();
	return (
		<DashboardPart heading={t('dashboard.connections.heading')} icon={PlugZap}>
			{sending === null ? (
				<p>{t('dashboard.connections.ok')}</p>
			) : (
				<Notice tone="warning">
					<ul className="flex list-disc flex-col gap-1 pl-6">
						{sending.disturbed ? <li>{t('home.sendingDisturbed')}</li> : null}
						{sending.secretExpiring ? <li>{t('home.sendingSecretExpiring')}</li> : null}
					</ul>
				</Notice>
			)}
			<Link className={`self-start ${buttonClass('secondary', 'sm')}`} to="/admin/sending">
				{t('dashboard.connections.link')}
			</Link>
		</DashboardPart>
	);
}

/**
 * The operations section of the dashboard (Design 10.1), for admins: the system sender when none
 * is set, the last run of the tick, the outbox, the connections, the age of the imports (with the
 * first import) and the setup of the brand. It names no contact: the admin role alone gives no
 * area (Design 11). The notices the start page showed before are part of it.
 *
 * @param props The props.
 * @param props.brandSetup Whether the brand was never saved: the section offers to set it up.
 * @param props.canImportMembers Whether the admin may import members: the first import is linked.
 * @param props.now The instant the page was loaded at; the ages are judged at it.
 * @param props.operations The section's data.
 * @returns The section.
 */
export function OperationsSection({
	brandSetup,
	canImportMembers,
	now,
	operations,
}: Readonly<{
	brandSetup: boolean;
	canImportMembers: boolean;
	now: Date;
	operations: OperationsOverview;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const headingId = useId();
	const systemSenderId = useId();
	const { heartbeat, imports, lastTick, noSystemSender, outbox, sending } = operations;
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-4">
			<h2 className="text-xl font-bold tracking-tight" id={headingId}>
				{t('dashboard.operations.heading')}
			</h2>
			{/* Login links and invitations do not go out yet (Design 14 of sub-plan 4). */}
			{noSystemSender ? (
				<section aria-labelledby={systemSenderId}>
					<Notice tone="warning">
						<p id={systemSenderId}>{t('home.noSystemSender')}</p>
						<Link
							className={`mt-2 inline-block ${buttonClass('secondary', 'sm')}`}
							to="/admin/sending"
						>
							{t('home.noSystemSenderLink')}
						</Link>
					</Notice>
				</section>
			) : null}
			{brandSetup ? (
				<Notice tone="info">
					<p>{t('home.setupBrandText')}</p>
					<Link className={`mt-2 inline-block ${buttonClass('secondary', 'sm')}`} to="/admin/brand">
						{t('home.setupBrand')}
					</Link>
				</Notice>
			) : null}
			<div className={PARTS_GRID}>
				<TickPart heartbeat={heartbeat} lastTick={lastTick} now={now} />
				<DashboardPart heading={t('dashboard.outbox.heading')} icon={Inbox}>
					<LineList lines={outboxLines(outbox, locale)} />
				</DashboardPart>
				<ConnectionsPart sending={sending} />
				<DashboardPart heading={t('dashboard.imports.heading')} icon={Upload}>
					<LineList lines={importLines(imports, now, locale)} />
					{imports.members.lastImportAt === null && canImportMembers ? (
						<Link
							className={`self-start ${buttonClass('secondary', 'sm')}`}
							to="/contacts/import/members"
						>
							{t('home.startFirstImport')}
						</Link>
					) : null}
				</DashboardPart>
			</div>
		</section>
	);
}
