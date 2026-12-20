import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback } from 'react';
import type { Key } from 'react-aria-components';
import {
	Button,
	Label,
	ListBox,
	ListBoxItem,
	Popover,
	Select,
	SelectValue,
} from 'react-aria-components';

import { optionClass, popoverClass, selectButtonClass } from '@/components/ui/field';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { ConnectionKind } from '@/server/sending/connections';

const KINDS: readonly Readonly<{ id: ConnectionKind; label: MessageKey }>[] = [
	{ id: 'graph', label: 'sending.kindGraph' },
	{ id: 'resend', label: 'sending.kindResend' },
];
const fieldClass = 'flex max-w-xl flex-col gap-1';

/**
 * The choice of the provider of a new connection; a stored connection names its provider.
 *
 * @param props The props.
 * @param props.kind The chosen kind.
 * @param props.isNew Whether the connection is new, so the kind can be chosen.
 * @param props.onChange Called with the new kind.
 * @returns The select, or the name of the kind.
 */
export function KindField({
	isNew,
	kind,
	onChange,
}: Readonly<{
	kind: ConnectionKind;
	isNew: boolean;
	onChange: (kind: ConnectionKind) => void;
}>): ReactNode {
	const t = useT();
	const change = useCallback(
		(key: Key | null) => {
			if (key === 'graph' || key === 'resend') onChange(key);
		},
		[onChange],
	);
	if (!isNew) {
		return (
			<p>
				<span className="font-semibold">{`${t('sending.kindLabel')}: `}</span>
				{t(kind === 'graph' ? 'sending.kindGraph' : 'sending.kindResend')}
			</p>
		);
	}
	return (
		<Select className={fieldClass} onChange={change} value={kind}>
			<Label className="font-semibold">{t('sending.kindLabel')}</Label>
			<Button className={selectButtonClass}>
				<SelectValue />
				<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
			</Button>
			<Popover className={popoverClass}>
				<ListBox className="outline-none">
					{KINDS.map((item) => (
						<ListBoxItem className={optionClass} id={item.id} key={item.id}>
							{t(item.label)}
						</ListBoxItem>
					))}
				</ListBox>
			</Popover>
		</Select>
	);
}
