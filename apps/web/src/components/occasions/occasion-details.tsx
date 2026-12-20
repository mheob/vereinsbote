import type { ReactNode } from 'react';
import { useId, useMemo } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import type { OccasionPage } from '@/functions/occasions';
import { useLocale, useT } from '@/i18n/use-t';
import { formatCalendarDate } from '@/server/contacts/calendar';
import type { OccasionDateRule, OccasionRecord } from '@/server/occasions/occasions';

import { ruleSummary, ruleTiming } from './rule-summary';
import { choiceOf } from './trigger-choice';

/**
 * An occasion as read-only text, for whoever may not change it and for an archived occasion.
 *
 * @param props The props.
 * @param props.page The occasion with the areas, templates and senders.
 * @returns The details.
 */
export function OccasionDetails({ page }: Readonly<{ page: OccasionPage }>): ReactNode {
	const t = useT();
	const { occasion } = page;
	const area = page.areas.find(({ id }) => id === occasion.areaId);
	const template = page.templates.find(({ id }) => id === occasion.templateId);
	const sender = page.senders.find(({ id }) => id === occasion.senderId);
	const rows: readonly (readonly [string, string | undefined])[] = [
		[t('occasions.areaLabel'), area?.name],
		[t('occasions.kindLabel'), t(`occasions.kind.${occasion.kind}`)],
		[t('occasions.templateLabel'), template?.name],
		[t('occasions.senderLabel'), sender?.label],
		[
			t('occasions.unsubscribeLabel'),
			occasion.unsubscribe ? t('occasions.yes') : t('occasions.no'),
		],
		[t('occasions.triggerLabel'), t(`occasions.trigger.${choiceOf(occasion)}`)],
	];
	return (
		<Card as="div">
			<CardBody>
				<dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3">
					{rows.map(([term, value]) => (
						<div className="contents" key={term}>
							<dt className="font-semibold">{term}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
			</CardBody>
		</Card>
	);
}

/**
 * The note on overlapping occasions (Design 6.1): the switched-on occasions of the area on the
 * same date field whose group overlaps; nothing without any.
 *
 * @param props The props.
 * @param props.names The names of the overlapping occasions.
 * @returns The note, or nothing.
 */
export function OverlapNote({ names }: Readonly<{ names: readonly string[] }>): ReactNode {
	const t = useT();
	if (names.length === 0) return null;
	const quoted = names.map((name) => t('occasions.quoted', { name })).join(', ');
	return <Notice tone="warning">{t('occasions.overlap', { names: quoted })}</Notice>;
}

/**
 * The date rule of an occasion in words (Design 6.5): the rule, when and to whom it sends, and
 * since when it is switched on; under it the switch (for whoever may send) and, for whoever reads
 * it without the form, the note on overlapping occasions (Design 6.1).
 *
 * @param props The props.
 * @param props.activeSince The club day the occasion was switched on; null while it is off.
 * @param props.children The switch, or nothing.
 * @param props.overlaps The names of the switched-on occasions that overlap with it.
 * @param props.rule The date rule.
 * @returns The section.
 */
export function DateRuleOverview({
	activeSince,
	children,
	overlaps,
	rule,
}: Readonly<{
	activeSince: OccasionRecord['activeSince'];
	children?: ReactNode;
	overlaps: readonly string[];
	rule: OccasionDateRule;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const headingId = useId();
	const state = useMemo(
		() => (
			<Badge tone={activeSince === null ? 'neutral' : 'success'}>
				{activeSince === null
					? t('occasions.inactive')
					: t('occasions.activeSince', { date: formatCalendarDate(activeSince, locale) })}
			</Badge>
		),
		[activeSince, locale, t],
	);
	return (
		<Card labelledBy={headingId}>
			<CardHeader actions={state} headingId={headingId} title={t('occasions.dateRuleHeading')} />
			<CardBody>
				<p>{ruleSummary(rule, t)}</p>
				<p>{ruleTiming(rule, t)}</p>
				{children}
				<OverlapNote names={overlaps} />
			</CardBody>
		</Card>
	);
}
