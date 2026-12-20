import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Key } from 'react-aria-components';
import { ComboBox, Input, Label, ListBox, ListBoxItem, Popover, Text } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { inputClass, optionClass, popoverClass } from '@/components/ui/field';
import { useDebouncedValue } from '@/components/use-debounced-value';
import { searchRecipients } from '@/functions/waves';
import { useT } from '@/i18n/use-t';
import { MAX_SEARCH_LENGTH } from '@/server/contacts/list-query';
import type { RecipientChoice } from '@/server/waves/recipient-search';
import type { RecipientSelection } from '@/server/waves/recipients';

import { selectionRequest } from './selection';

/** How long the search waits after the last key. */
const SEARCH_DELAY_MS = 300;

const KIND_LABELS = {
	member: 'send.contactKind.member',
	partner: 'send.contactKind.partner',
} as const;

/**
 * The contacts a search found, with the picked one kept in the list, so that the box can show it
 * while a new search is on its way.
 *
 * @param found What the search found.
 * @param picked The picked contact.
 * @returns The contacts.
 */
function withPicked(
	found: readonly Readonly<RecipientChoice>[],
	picked: Readonly<RecipientChoice> | null,
): readonly Readonly<RecipientChoice>[] {
	if (picked === null || found.some(({ id }) => id === picked.id)) return found;
	return [picked, ...found];
}

/**
 * A search of contacts by a term: the contacts found, or a refusal, which the page meets elsewhere
 * (the list then stays empty).
 */
/**
 * What a search gives: the contacts, none (`ok: false`), `FAILED` when the call failed, or
 * undefined after a redirect (the session ended), which the picker leaves alone.
 */
type ContactSearchAnswer =
	| Readonly<{ ok: true; contacts: readonly RecipientChoice[] }>
	| Readonly<{ ok: false }>
	| typeof FAILED
	| undefined;

type ContactSearch = (term: string) => Promise<ContactSearchAnswer>;

/** What the box shows and does, whatever it searches. */
interface PickerProps {
	readonly announce: Announce;
	readonly help: string;
	readonly label: string;
	readonly onPick: (contact: Readonly<RecipientChoice>) => void;
	readonly picked: Readonly<RecipientChoice> | null;
}

/**
 * The search of a picker: after a pause in typing the term goes to the server by POST, never into
 * a URL. An answer that a later search overtook is dropped.
 *
 * @param search Searches by a term.
 * @param term The term as typed.
 * @param announce Announces a failed search.
 * @returns The contacts found for the latest term.
 */
function useContactSearch(
	search: ContactSearch,
	term: string,
	announce: Announce,
): readonly Readonly<RecipientChoice>[] {
	const t = useT();
	const [found, setFound] = useState<readonly Readonly<RecipientChoice>[]>([]);
	const query = useDebouncedValue(term, SEARCH_DELAY_MS);
	useEffect(() => {
		let current = true;
		async function run(): Promise<void> {
			const result = await settle(search(query));
			if (!current || result === undefined) return;
			if (result === FAILED) announce(t('auth.requestFailed'), 'alert');
			else if (result.ok) setFound(result.contacts);
			else setFound([]);
		}
		// oxlint-disable-next-line no-void -- `run` never rejects: `settle` catches a failed call
		void run();
		return () => {
			current = false;
		};
	}, [announce, query, search, t]);
	return found;
}

/**
 * A box that finds a contact by a search the caller gives: the recipients of a send flow, or the
 * members of an occasion's preview. Each option names the contact and its kind.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.help The description below the box.
 * @param props.label The label of the box.
 * @param props.onPick Called with the contact the user picked.
 * @param props.picked The contact the box shows, or null: it empties after each pick.
 * @param props.search Searches by a term; a new function searches anew.
 * @returns The combo box.
 */
export function ContactPicker({
	announce,
	help,
	label,
	onPick,
	picked,
	search,
}: PickerProps & Readonly<{ search: ContactSearch }>): ReactNode {
	const t = useT();
	const [input, setInput] = useState(picked?.name ?? '');
	// A picked name in the box is no search term: the list stays as it was.
	const term = input === picked?.name ? '' : input;
	const found = useContactSearch(search, term, announce);
	const items = useMemo(() => withPicked(found, picked), [found, picked]);
	const select = useCallback(
		(key: Key | null) => {
			const contact = items.find(({ id }) => id === key);
			if (contact === undefined) return;
			onPick(contact);
			// Without a contact to show the box empties for the next search.
			if (picked === null) setInput('');
		},
		[items, onPick, picked],
	);
	const renderEmpty = useCallback(
		() => <span className="block px-3 py-1.5">{t('send.pickNone')}</span>,
		[t],
	);
	return (
		<ComboBox
			allowsEmptyCollection
			className="flex max-w-md flex-col gap-1"
			inputValue={input}
			items={items}
			menuTrigger="focus"
			onChange={select}
			onInputChange={setInput}
			value={picked?.id ?? null}
		>
			<Label className="font-semibold">{label}</Label>
			<Input autoComplete="off" className={inputClass} maxLength={MAX_SEARCH_LENGTH} />
			<Text className="text-sm text-fg-muted" slot="description">
				{help}
			</Text>
			<Popover className={popoverClass}>
				<ListBox className="max-h-60 overflow-auto outline-none" renderEmptyState={renderEmpty}>
					{(item: Readonly<RecipientChoice>) => (
						<ListBoxItem className={optionClass} id={item.id} textValue={item.name}>
							{t('send.pickOption', { kind: t(KIND_LABELS[item.kind]), name: item.name })}
						</ListBoxItem>
					)}
				</ListBox>
			</Popover>
		</ComboBox>
	);
}

/**
 * A box that finds a contact of a selection: to pick recipients one by one, or the contact the
 * preview of the send flow shows.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.help The description below the box.
 * @param props.label The label of the box.
 * @param props.occasionId The occasion.
 * @param props.onPick Called with the contact the user picked.
 * @param props.picked The contact the box shows, or null: it empties after each pick.
 * @param props.selection The selection to search in.
 * @returns The combo box.
 */
export function RecipientPicker({
	announce,
	help,
	label,
	occasionId,
	onPick,
	picked,
	selection,
}: PickerProps & Readonly<{ occasionId: string; selection: RecipientSelection }>): ReactNode {
	const searchFn = useServerFn(searchRecipients);
	const search = useCallback<ContactSearch>(
		async (term) =>
			searchFn({ data: { occasionId, selection: selectionRequest(selection), term } }),
		[occasionId, searchFn, selection],
	);
	return (
		<ContactPicker
			announce={announce}
			help={help}
			label={label}
			onPick={onPick}
			picked={picked}
			search={search}
		/>
	);
}

export type { ContactSearch, ContactSearchAnswer };
