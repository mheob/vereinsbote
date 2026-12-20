import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useMemo } from 'react';

import { WaveTable } from '@/components/sending/wave-table';
import { Card, CardHeader } from '@/components/ui/card';
import { linkClass } from '@/components/ui/link';
import { useT } from '@/i18n/use-t';
import type { WaveRow } from '@/server/waves/overview';

/**
 * The last waves of an occasion as a card, with the link to the sending overview.
 *
 * @param props The props.
 * @param props.name The occasion's name, for the table's name.
 * @param props.waves The waves.
 * @returns The card.
 */
export function OccasionWaves({
	name,
	waves,
}: Readonly<{ name: string; waves: readonly WaveRow[] }>): ReactNode {
	const t = useT();
	const link = useMemo(
		() => (
			<Link className={linkClass} to="/sending">
				{t('occasions.wavesLink')}
			</Link>
		),
		[t],
	);
	return (
		<Card labelledBy="occasion-waves">
			<CardHeader actions={link} headingId="occasion-waves" title={t('occasions.wavesHeading')} />
			<WaveTable
				emptyText={t('occasions.wavesEmpty')}
				label={t('occasions.wavesCaption', { name })}
				waves={waves}
			/>
		</Card>
	);
}
