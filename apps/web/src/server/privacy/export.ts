/*
 * A contact export as the server functions hand it to the browser (design 9.1, 9.4): the data the
 * person may see (`collectContactExport`, which loads the access itself, outside any transaction),
 * rendered as one HTML file (`renderContactExport`), and one `contact.exported` in the activity
 * log once the file is made. There is no download URL: the file goes back as the result of a POST
 * and the browser saves it. Every refusal is a result, a missing right too.
 */
import { writeAudit } from '@/server/audit/audit';
import type { Db } from '@/server/db/client';
import type { Principal } from '@/server/permissions/principal';
import { ForbiddenError } from '@/server/permissions/principal';

import type { ExportResult, ExportSubject } from './export-data';
import { collectContactExport } from './export-data';
import { renderContactExport } from './export-html';

/**
 * The file of an export, or why there is none: the person may not export the kind (`forbidden`),
 * the contact is gone, the number or address does not make a key (`invalid`), nothing the person
 * may see is known (`nothing`, with the areas it did not look at), or a contact of the stock has
 * the key (`current`).
 */
type ExportDownload =
	| Readonly<{ ok: true; fileName: string; html: string }>
	| Readonly<{ ok: false; failure: 'forbidden' | 'gone' | 'invalid' }>
	| Readonly<{ ok: false; failure: 'nothing'; areaNames: readonly string[] }>
	| Readonly<{ ok: false; failure: 'current'; contactId: string }>;

type Forbidden = Readonly<{ ok: false; failure: 'forbidden' }>;

const FORBIDDEN: Forbidden = { failure: 'forbidden', ok: false };

/**
 * Collects the export, with a missing right as a result.
 *
 * @param db The database.
 * @param principal Who exports.
 * @param subject The contact, or a former contact by its number or address.
 * @param now The instant of the export.
 * @returns The data, or why there is none.
 */
// oxlint-disable-next-line max-params -- the parameters of `collectContactExport`
async function collect(
	db: Db,
	principal: Principal,
	subject: Readonly<ExportSubject>,
	now: Date,
): Promise<ExportResult | Forbidden> {
	try {
		return await collectContactExport(db, principal, subject, now);
	} catch (error) {
		if (error instanceof ForbiddenError) return FORBIDDEN;
		throw error;
	}
}

/**
 * Makes the export file of a contact, or of a former contact by its number or address, and logs
 * it: `contact.exported` with the contact's audit target (a former one by `<kind>:<number>`, none
 * by address, and `{ former: true }`). A refusal logs nothing.
 *
 * @param db The database.
 * @param principal Who exports; needs `edit` in the area of the kind.
 * @param subject The contact, or a former contact by its number or address.
 * @param now The instant of the export.
 * @returns The file name and the HTML, or why there is none.
 */
// oxlint-disable-next-line max-params -- see collect
async function exportContact(
	db: Db,
	principal: Principal,
	subject: Readonly<ExportSubject>,
	now: Date,
): Promise<ExportDownload> {
	const result = await collect(db, principal, subject, now);
	if (!result.ok) return result;
	const { fileName, html } = renderContactExport(result.data);
	await writeAudit(db, {
		action: 'contact.exported',
		actorUserId: principal.userId,
		...(result.auditTarget === null ? {} : { target: result.auditTarget }),
		...(result.data.former ? { details: { former: true } } : {}),
	});
	return { fileName, html, ok: true };
}

export { exportContact };
export type { ExportDownload };
