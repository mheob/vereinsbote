import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useMemo } from 'react';

import { linkClass } from '@/components/styles';
import { useT } from '@/i18n/use-t';
import type { DocumentType } from '@/server/invoices/limits';

/**
 * The links from an occasion's page into its sending: the send flow of a manual occasion and the
 * invoice flow of an invoice occasion, each only for whoever may use it. The invoice link names
 * credit notes in a credit note occasion.
 *
 * @param props The props.
 * @param props.canSend Whether the user may send the occasion through the send flow.
 * @param props.canSendInvoices Whether the user may send its invoices or credit notes.
 * @param props.occasion The occasion: id, name and document type.
 * @param props.occasion.documentType The document type of an invoice occasion, else `null`.
 * @param props.occasion.id The occasion.
 * @param props.occasion.name Its name, for the links' accessible names.
 * @returns The links the user may follow, or nothing.
 */
export function OccasionSendLinks({
	canSend,
	canSendInvoices,
	occasion,
}: Readonly<{
	canSend: boolean;
	canSendInvoices: boolean;
	occasion: Readonly<{ documentType: DocumentType | null; id: string; name: string }>;
}>): ReactNode {
	const t = useT();
	const { name } = occasion;
	const params = useMemo(() => ({ occasionId: occasion.id }), [occasion.id]);
	const creditNotes = occasion.documentType === 'creditNote';
	const invoicesAria = creditNotes ? 'occasions.sendCreditNotesAria' : 'occasions.sendInvoicesAria';
	const invoicesText = creditNotes ? 'occasions.sendCreditNotes' : 'occasions.sendInvoices';
	return (
		<>
			{canSend ? (
				<Link
					aria-label={t('occasions.sendAria', { name })}
					className={`self-start ${linkClass}`}
					params={params}
					to="/occasions/$occasionId/send"
				>
					{t('occasions.send')}
				</Link>
			) : null}
			{canSendInvoices ? (
				<Link
					aria-label={t(invoicesAria, { name })}
					className={`self-start ${linkClass}`}
					params={params}
					to="/occasions/$occasionId/invoices"
				>
					{t(invoicesText)}
				</Link>
			) : null}
		</>
	);
}
