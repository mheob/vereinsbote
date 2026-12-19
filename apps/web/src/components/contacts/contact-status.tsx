import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { useT } from '@/i18n/use-t';

/**
 * The state of a contact in the list, as badges: suppressed, its address marked invalid, both or
 * none.
 *
 * @param props The props.
 * @param props.invalidEmail Whether the address is marked invalid.
 * @param props.suppressed Whether the contact is suppressed.
 * @returns The badges, or nothing.
 */
export function ContactStatus({
	invalidEmail,
	suppressed,
}: Readonly<{ invalidEmail: boolean; suppressed: boolean }>): ReactNode {
	const t = useT();
	if (!invalidEmail && !suppressed) return null;
	return (
		<span className="flex flex-wrap gap-1.5">
			{suppressed ? <Badge tone="neutral">{t('contacts.suppressed')}</Badge> : null}
			{invalidEmail ? <Badge tone="warning">{t('contacts.invalidEmail')}</Badge> : null}
		</span>
	);
}
