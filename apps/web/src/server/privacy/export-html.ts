import type { MessageKey } from '@/i18n/translate';
/*
 * The contact export as one HTML file (design 9.3): German, its own CSS (also for print), and a
 * Content-Security-Policy that loads nothing and runs no script. Pure, no server imports: the text
 * comes from the message files, every value from the data is escaped, and no value of the data
 * ends up in the file name.
 */
import { translate } from '@/i18n/translate';
import { escapeHtml } from '@/mail/escape';
import { CLUB_TIME_ZONE } from '@/server/contacts/calendar';
import type { BuiltinProtectedField } from '@/server/contacts/fields';
import { DEFAULT_CURRENCY } from '@/server/invoices/limits';
import { formatInvoiceAmount } from '@/server/invoices/values';

import type {
	ContactExport,
	ExportField,
	ExportFieldLabel,
	ExportGapLabel,
	ShownAction,
} from './export-data';

type Mail = ContactExport['mails'][number];
type Field = NonNullable<ContactExport['fields']>[number];

const CONTENT_SECURITY_POLICY = "default-src 'none'; style-src 'unsafe-inline'";

const STYLE = `
body { font-family: system-ui, sans-serif; line-height: 1.5; margin: 2rem auto; max-width: 60rem; padding: 0 1rem; color: #111; }
h1 { font-size: 1.6rem; }
h2 { font-size: 1.25rem; margin-top: 2rem; border-bottom: 1px solid #999; }
h3 { font-size: 1.05rem; }
table { border-collapse: collapse; margin: 0.5rem 0 1rem; width: 100%; }
th, td { border: 1px solid #999; padding: 0.3rem 0.5rem; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
th { background: #eee; }
dt { font-weight: bold; }
dd { margin: 0 0 0.5rem; }
@media print {
	body { margin: 0; max-width: none; }
	h2 { break-after: avoid; }
	tr { break-inside: avoid; }
}
`;

const FIELD_LABELS: Readonly<Record<ExportField | BuiltinProtectedField, MessageKey>> = {
	address: 'export.field.address',
	birthDate: 'import.field.birthDate',
	city: 'import.field.city',
	customerNumber: 'import.field.customerNumber',
	email: 'import.field.email',
	entryDate: 'import.field.entryDate',
	exitDate: 'import.field.exitDate',
	firstName: 'import.field.firstName',
	gender: 'import.field.gender',
	groups: 'import.field.groups',
	invoiceEmail: 'import.field.invoiceEmail',
	lastName: 'import.field.lastName',
	memberNumber: 'import.field.memberNumber',
	organization: 'import.field.organization',
	postalCode: 'import.field.postalCode',
	street: 'import.field.street',
	tags: 'mail.placeholder.contact.tags',
};

/** The log actions of an export (`SHOWN_ACTIONS` in `export-data.ts`) by their message. */
const ACTION_LABELS: Readonly<Record<ShownAction, MessageKey>> = {
	'contact.bounce_cleared': 'export.action.contact.bounce_cleared',
	'contact.exported': 'export.action.contact.exported',
	'contact.opt_out_removed': 'export.action.contact.opt_out_removed',
	'contact.opted_out': 'export.action.contact.opted_out',
	'contact.orphan_deleted': 'export.action.contact.orphan_deleted',
	'contact.suppressed': 'export.action.contact.suppressed',
	'contact.unsubscribe_undone': 'export.action.contact.unsubscribe_undone',
	'contact.unsubscribed': 'export.action.contact.unsubscribed',
	'contact.unsuppressed': 'export.action.contact.unsuppressed',
	'occasion.mail_released': 'export.action.occasion.mail_released',
	'occasion.mail_stopped': 'export.action.occasion.mail_stopped',
	'partner.created': 'export.action.partner.created',
	'partner.deleted': 'export.action.partner.deleted',
	'partner.updated': 'export.action.partner.updated',
};

const DATE_FIELDS: ReadonlySet<string> = new Set(['birthDate', 'entryDate', 'exitDate']);
const GENDER_LABELS: Readonly<Record<string, MessageKey>> = {
	diverse: 'export.gender.diverse',
	female: 'export.gender.female',
	male: 'export.gender.male',
	unspecified: 'export.gender.unspecified',
};

const ISO_DAY = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const ISO_LOCAL = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})T(?<time>\d{2}:\d{2})$/u;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*Z$/u;
const DAY_FORMAT = new Intl.DateTimeFormat('de-DE', {
	day: '2-digit',
	month: '2-digit',
	timeZone: CLUB_TIME_ZONE,
	year: 'numeric',
});
const TIME_FORMAT = new Intl.DateTimeFormat('de-DE', {
	hour: '2-digit',
	hourCycle: 'h23',
	minute: '2-digit',
	timeZone: CLUB_TIME_ZONE,
});

/**
 * Escapes a value for the text of the file. Besides `escapeHtml` it writes `=` as a character
 * reference, so no value reads like an attribute (`src=`, `href=`), not even as plain text.
 *
 * @param value The value.
 * @returns The escaped text.
 */
function escapeText(value: string): string {
	return escapeHtml(value).replaceAll('=', '&#61;');
}

/**
 * Translates into German. The result is plain text and still has to be escaped.
 *
 * @param key The message key.
 * @param params The parameters of the text.
 * @returns The German text.
 */
function t(key: MessageKey, params?: Readonly<Record<string, string | number>>): string {
	return translate('de', key, params);
}

/**
 * Writes an ISO date or time for German readers. An instant is shown in the club's time zone; a
 * date and a time without a zone stay as they are. Anything else is kept.
 *
 * @param value The ISO string.
 * @returns The text, for example `11.12.2026` or `11.12.2026, 09:15 Uhr`.
 */
function formatDate(value: string): string {
	const day = ISO_DAY.exec(value)?.groups;
	if (day) return `${day.day}.${day.month}.${day.year}`;
	const local = ISO_LOCAL.exec(value)?.groups;
	if (local && !value.endsWith('Z')) {
		return `${local.day}.${local.month}.${local.year}, ${local.time}`;
	}
	if (ISO_INSTANT.test(value)) {
		const at = new Date(value);
		if (!Number.isNaN(at.getTime())) {
			return t('export.dateTime', { date: DAY_FORMAT.format(at), time: TIME_FORMAT.format(at) });
		}
	}
	return value;
}

/**
 * Writes an ISO date or instant as a date only; an instant counts in the club's time zone.
 *
 * @param value The ISO string.
 * @returns The German date; the value itself when it is no ISO date.
 */
function formatDay(value: string): string {
	if (ISO_INSTANT.test(value)) {
		const at = new Date(value);
		if (!Number.isNaN(at.getTime())) return DAY_FORMAT.format(at);
	}
	return formatDate(value.slice(0, 'YYYY-MM-DD'.length));
}

/**
 * @param text Plain text.
 * @returns The text as the content of a cell.
 */
function cell(text: string): string {
	return `<td>${escapeText(text)}</td>`;
}

/**
 * Builds a table with header cells.
 *
 * @param caption The caption.
 * @param columns The column headings.
 * @param rows The cells of each row, as plain text.
 * @returns The HTML of the table.
 */
function table(
	caption: string,
	columns: readonly string[],
	rows: readonly (readonly string[])[],
): string {
	const head = columns.map((column) => `<th scope="col">${escapeText(column)}</th>`).join('');
	const body = rows.map((row) => `<tr>${row.map((text) => cell(text)).join('')}</tr>`).join('');
	return `<table><caption>${escapeText(caption)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/**
 * @param text Plain text.
 * @returns A paragraph.
 */
function paragraph(text: string): string {
	return `<p>${escapeText(text)}</p>`;
}

/**
 * @param title The title of the section.
 * @param content The HTML inside.
 * @returns The section.
 */
function section(title: string, content: string): string {
	return `<section><h2>${escapeText(title)}</h2>${content}</section>`;
}

/**
 * @param field The field, a built-in one by its key or a custom one by its name.
 * @returns The German label.
 */
function fieldLabel(field: ExportFieldLabel | ExportGapLabel): string {
	return 'custom' in field ? field.custom : t(FIELD_LABELS[field.field]);
}

/**
 * @param action A log action of an export.
 * @returns Its German text; the action itself for one without a text.
 */
function actionLabel(action: ShownAction): string {
	return t(ACTION_LABELS[action]);
}

/**
 * @param field A master data field.
 * @returns The value as shown: dates in German, the gender by its word.
 */
function fieldValue(field: Field): string {
	if (!('field' in field.label)) return field.value;
	if (DATE_FIELDS.has(field.label.field)) return formatDate(field.value);
	if (field.label.field === 'gender') {
		const key = GENDER_LABELS[field.value];
		return key === undefined ? field.value : t(key);
	}
	return field.value;
}

/**
 * @param data The export.
 * @returns The head: club, day, kind, the purpose and the periods.
 */
function renderHead(data: ContactExport): string {
	const club = data.clubName === null || data.clubName === '' ? null : data.clubName;
	const kindLabel = t(`export.kind.${data.kind}`);
	const rows = [
		club === null ? '' : `<dt>${escapeText(t('export.headClub'))}</dt><dd>${escapeText(club)}</dd>`,
		`<dt>${escapeText(t('export.headCreatedOn'))}</dt><dd>${escapeText(formatDate(data.createdOn))}</dd>`,
		`<dt>${escapeText(t('export.headKind'))}</dt><dd>${escapeText(kindLabel)}</dd>`,
	];
	return [
		`<h1>${escapeText(t('export.title'))}</h1>`,
		`<dl>${rows.join('')}</dl>`,
		paragraph(t('export.headPurpose')),
		paragraph(
			t('export.headRetention', {
				auditLog: data.retention.auditLogMonths,
				orphan: data.retention.orphanMonths,
				sendLog: data.retention.sendLogMonths,
			}),
		),
		data.former ? paragraph(t('export.formerNote')) : '',
	].join('');
}

/**
 * @param rows The rows of a part.
 * @param render Renders the table of a non-empty part.
 * @returns The table, or a sentence for an empty part.
 */
function tableOrEmpty<Row>(rows: readonly Row[], render: (rows: readonly Row[]) => string): string {
	return rows.length === 0 ? paragraph(t('export.noEntries')) : render(rows);
}

/**
 * @param data The export.
 * @returns The suppression, the opt-outs and the bounce marks.
 */
function renderStatus(data: ContactExport): string {
	const suppression =
		data.suppression === null
			? paragraph(t('export.statusNotSuppressed'))
			: paragraph(t('export.statusSuppressed', { date: formatDay(data.suppression.at) }));
	const optOuts = tableOrEmpty(data.optOuts, (rows) =>
		table(
			t('export.statusOptOuts'),
			[t('export.column.area'), t('export.column.occasion'), t('export.column.date')],
			rows.map((row) => [
				row.areaName,
				row.occasionName ?? t('export.optOutArea'),
				formatDay(row.at),
			]),
		),
	);
	const bounces = tableOrEmpty(data.bounces, (rows) =>
		table(
			t('export.statusBounces'),
			[t('export.column.address'), t('export.column.source'), t('export.column.date')],
			rows.map((row) => [
				row.email,
				t(row.source === 'graph' ? 'export.sourceGraph' : 'export.sourceResend'),
				formatDay(row.at),
			]),
		),
	);
	return [
		`<h3>${escapeText(t('export.statusSuppression'))}</h3>`,
		suppression,
		`<h3>${escapeText(t('export.statusOptOuts'))}</h3>`,
		optOuts,
		`<h3>${escapeText(t('export.statusBounces'))}</h3>`,
		bounces,
	].join('');
}

/**
 * @param mail A mail.
 * @returns The cells of the invoice columns; empty ones for a mail without invoice.
 */
function invoiceCells(mail: Mail): string[] {
	const { invoice } = mail;
	if (invoice === null) return ['', '', '', ''];
	const amount =
		invoice.amount === null
			? ''
			: formatInvoiceAmount(invoice.amount, invoice.currency ?? DEFAULT_CURRENCY);
	return [
		invoice.number,
		amount,
		invoice.dueDate === null ? '' : formatDate(invoice.dueDate),
		invoice.files.join(', '),
	];
}

/**
 * @param mails The mails.
 * @returns The send log table; invoice and event columns only when a mail has them.
 */
function renderMails(mails: readonly Mail[]): string {
	const hasInvoice = mails.some((mail) => mail.invoice !== null);
	const hasEvent = mails.some((mail) => mail.event !== null);
	const columns = [
		t('export.column.date'),
		t('export.column.occasion'),
		t('export.column.area'),
		t('export.column.subject'),
		t('export.column.address'),
		t('export.column.status'),
		...(hasInvoice
			? [
					t('export.column.invoiceNumber'),
					t('export.column.amount'),
					t('export.column.dueDate'),
					t('export.column.files'),
				]
			: []),
		...(hasEvent ? [t('export.column.event')] : []),
	];
	const rows = mails.map((mail) => [
		formatDate(mail.at),
		mail.occasionName,
		mail.areaName,
		mail.subject,
		mail.email,
		t(`outbox.status.${mail.status}`),
		...(hasInvoice ? invoiceCells(mail) : []),
		...(hasEvent
			? [mail.event === null ? '' : `${mail.event.title}, ${formatDate(mail.event.start)}`]
			: []),
	]);
	return table(t('export.sectionMails'), columns, rows);
}

/**
 * @param data The export.
 * @returns The "not included" section.
 */
function renderGaps(data: ContactExport): string {
	const { fields, areaNames } = data.gaps;
	const fieldList =
		fields.length === 0
			? ''
			: `${paragraph(t('export.gapsFields'))}<ul>${fields
					.map(
						(gap) =>
							`<li>${escapeText(
								t('export.gapsFieldItem', {
									areas: gap.areaNames.join(', '),
									field: fieldLabel(gap.name),
								}),
							)}</li>`,
					)
					.join('')}</ul>`;
	const areaText =
		areaNames.length === 0 ? '' : paragraph(t('export.gapsAreas', { areas: areaNames.join(', ') }));
	const nothingLeftOut = fields.length === 0 && areaNames.length === 0;
	return [
		fieldList,
		areaText,
		paragraph(t(nothingLeftOut ? 'export.gapsNone' : 'export.gapsOthers')),
		paragraph(t('export.gapsLimit')),
	].join('');
}

/**
 * Renders a contact export as a self-contained HTML file.
 *
 * @param data The collected export.
 * @returns The file name (kind and day only) and the HTML document.
 */
function renderContactExport(data: ContactExport): Readonly<{ fileName: string; html: string }> {
	const kind = t(`export.kind.${data.kind}`);
	const sections = [
		data.fields === null
			? ''
			: section(
					t('export.sectionMasterData'),
					tableOrEmpty(data.fields, (rows) =>
						table(
							t('export.sectionMasterData'),
							[t('export.column.field'), t('export.column.value')],
							rows.map((row) => [fieldLabel(row.label), fieldValue(row)]),
						),
					),
				),
		section(t('export.sectionStatus'), renderStatus(data)),
		section(t('export.sectionMails'), tableOrEmpty(data.mails, renderMails)),
		section(
			t('export.sectionLogbook'),
			tableOrEmpty(data.logbook, (rows) =>
				table(
					t('export.sectionLogbook'),
					[t('export.column.occasion'), t('export.column.year'), t('export.column.result')],
					rows.map((row) => [
						row.occasionName,
						String(row.year),
						t(`export.logbookState.${row.state}`),
					]),
				),
			),
		),
		section(
			t('export.sectionAudit'),
			tableOrEmpty(data.audit, (rows) =>
				table(
					t('export.sectionAudit'),
					[t('export.column.date'), t('export.column.entry')],
					rows.map((row) => [formatDate(row.at), actionLabel(row.action)]),
				),
			),
		),
		section(t('export.sectionGaps'), renderGaps(data)),
	];
	const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(t('export.documentTitle', { kind }))}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${renderHead(data)}
${sections.join('\n')}
</main>
</body>
</html>
`;
	return { fileName: `auskunft-${kind.toLowerCase()}-${data.createdOn}.html`, html };
}

export { renderContactExport };
