import type { ReactNode } from 'react';

import type { Announce } from '@/components/announcements';
import { useT } from '@/i18n/use-t';
import type { DocumentType } from '@/server/invoices/limits';

import type { RemovedOccasion } from './delete-occasion-dialog';
import { DeleteOccasionDialog } from './delete-occasion-dialog';
import { OccasionSendLinks } from './send-links';

/**
 * The actions in the head of an occasion's page: the links into its sending, for whoever may
 * send, and the deletion (an archiving for an occasion with waves), for whoever may edit.
 *
 * @param props The props.
 * @param props.announce Announces results in the page's live region.
 * @param props.canDelete Whether the user may delete or archive the occasion.
 * @param props.canSend Whether the user may send the occasion through the send flow.
 * @param props.canSendInvoices Whether the user may send its invoices or credit notes.
 * @param props.occasion The occasion.
 * @param props.onRemoved Called when the occasion is gone or archived.
 * @returns The actions.
 */
export function OccasionActions({
	announce,
	canDelete,
	canSend,
	canSendInvoices,
	occasion,
	onRemoved,
}: Readonly<{
	announce: Announce;
	canDelete: boolean;
	canSend: boolean;
	canSendInvoices: boolean;
	occasion: Readonly<{
		documentType: DocumentType | null;
		id: string;
		name: string;
		openWaves: number;
		version: number;
		waves: number;
	}>;
	onRemoved: (result: RemovedOccasion) => void;
}>): ReactNode {
	const t = useT();
	const { name } = occasion;
	return (
		<>
			<OccasionSendLinks canSend={canSend} canSendInvoices={canSendInvoices} occasion={occasion} />
			{canDelete ? (
				<DeleteOccasionDialog
					announce={announce}
					label={t(occasion.waves > 0 ? 'occasions.archiveAria' : 'occasions.deleteAria', { name })}
					occasion={occasion}
					onRemoved={onRemoved}
				/>
			) : null}
		</>
	);
}
