import type { ReactNode } from 'react';
import { useCallback } from 'react';
import { Button } from 'react-aria-components';

import { buttonClass } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { useT } from '@/i18n/use-t';

/**
 * The refusal of a save because the brand was changed meanwhile (in another tab, by another
 * admin), with the button that loads the page anew.
 *
 * @returns The notice, announced at once.
 */
export function ChangedNotice(): ReactNode {
	const t = useT();
	const reload = useCallback(() => {
		globalThis.location.reload();
	}, []);
	return (
		<Notice role="alert" tone="danger">
			<div className="flex flex-wrap items-center gap-3">
				<p>{t('brand.changed')}</p>
				<Button className={buttonClass('secondary', 'sm')} onPress={reload}>
					{t('brand.reload')}
				</Button>
			</div>
		</Notice>
	);
}
