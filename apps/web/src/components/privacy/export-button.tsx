import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useTransition } from 'react';
import { Button } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { secondaryButtonClass } from '@/components/styles';
import { useHydrated } from '@/components/use-hydrated';
import type { ExportDownload } from '@/functions/privacy';
import { downloadContactExport } from '@/functions/privacy';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';

import { saveHtmlFile } from './save-file';

/**
 * The message of a refused or failed download from a contact's page.
 *
 * @param result The refusal, or `failed`.
 * @returns The key of the message.
 */
function failureMessage(result: Exclude<ExportDownload, { ok: true }> | typeof FAILED): MessageKey {
	if (result === FAILED) return 'auth.requestFailed';
	if (result.failure === 'gone') return 'contact.gone';
	return result.failure === 'forbidden' ? 'contactExport.forbidden' : 'auth.requestFailed';
}

/**
 * „Auskunft herunterladen“ on a contact's page (design 9.1): the server makes the file, the
 * browser saves it, the page announces its name. The contact's id goes by POST; there is no
 * download URL. The button keeps the focus and is pending meanwhile.
 *
 * @param props The props.
 * @param props.announce Announces the result in the page's live region.
 * @param props.contactId The contact.
 * @returns The button.
 */
export function ExportButton({
	announce,
	contactId,
}: Readonly<{ announce: Announce; contactId: string }>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const download = useServerFn(downloadContactExport);
	const [isPending, startPending] = useTransition();
	const onPress = useCallback(() => {
		startPending(async () => {
			const result = await settle(download({ data: { contactId } }));
			if (result === undefined) return;
			if (result === FAILED || !result.ok) {
				announce(t(failureMessage(result)), 'alert');
				return;
			}
			saveHtmlFile(result.fileName, result.html);
			announce(t('contactExport.downloaded', { fileName: result.fileName }), 'status');
		});
	}, [announce, contactId, download, t]);
	return (
		<Button
			className={`self-start ${secondaryButtonClass}`}
			// Pending until hydrated: focusable, but a press does nothing yet.
			isPending={!hydrated || isPending}
			onPress={onPress}
		>
			{t('contactExport.download')}
		</Button>
	);
}
