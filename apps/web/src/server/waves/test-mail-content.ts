/*
 * What a test mail carries (Design 10.4): the occasion's template compiled as a wave sends it,
 * filled with the values of the contact the preview shows (`previewValues`, the user's view), for
 * an occasion with a date rule also with the occasion values of the member's next anniversary
 * (`memberOccasionValues`), and with the unsubscribe link of test mails, the files of the flow,
 * „[Test] “ before the subject, from the occasion's sender to the user's own address. The event of
 * a manual flow fills the template like at the confirmation, and its `.ics` goes last among the
 * files, with a UID and a time stamp of its own (no wave exists yet). Nothing here sends.
 */
import { UNSUBSCRIBE_URL_KEY } from '@/mail/placeholders/registry';
import type { FilledMail } from '@/mail/render/fill';
import { fillMail } from '@/mail/render/fill';
import { TEST_UNSUBSCRIBE_PATH } from '@/paths';
import { AttachmentMissingError, readAttachments } from '@/server/attachments/attachments';
import { ContactNotFoundError } from '@/server/contacts/errors';
import { memberOccasionValues } from '@/server/date-rules/preview';
import type { Db } from '@/server/db/client';
import { invoiceValues } from '@/server/invoices/values';
import type { OccasionRecord } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import { SenderNotFoundError } from '@/server/sending/errors';
import type { SenderSummary } from '@/server/sending/senders';
import { loadSender } from '@/server/sending/senders';
import type { MailAttachment, OutgoingMail } from '@/server/sending/transport';
import { newMessageId } from '@/server/sending/transport';
import type { ObjectStorage } from '@/server/storage/storage';
import { StorageNotConfiguredError } from '@/server/storage/storage';
import { previewValues } from '@/server/templates/preview-values';
import { findUserById } from '@/server/users/repo';

import { WaveAttachmentsGoneError } from './errors';
import type { InvoiceValuesInput } from './invoice-support';
import { partnerOf, testFilesFit } from './invoice-support';
import type { WaveEvent } from './wave-event';
import { testMailEventFiles } from './wave-event';
import type { WaveAttachment } from './waves';
import { compileFor, freeAttachments } from './waves';

/**
 * Why a test mail was refused: the user's hour is used up, the mail is too large for Graph, the
 * template does not compile for the occasion, the contact lacks required values (`keys`), the
 * invoice values of an invoice occasion are invalid (`keys`), the event of the flow does not pass
 * `checkEvent` (`event`), or the template uses event values and the flow gave no event
 * (`eventMissing`).
 */
type TestMailRefusal =
	| 'compile'
	| 'event'
	| 'eventMissing'
	| 'graphTooLarge'
	| 'missing'
	| 'rate'
	| 'values';

/** A refused test mail; `keys` names the missing values of `missing` or the invalid ones of `values`. */
interface RefusedTestMail {
	refused: TestMailRefusal;
	keys?: string[];
}

/** A test mail ready to go, with its sender. */
interface BuiltTestMail {
	readonly mail: OutgoingMail;
	readonly sender: SenderSummary;
}

/**
 * What building a test mail reads: the database, the storage, the origin of the app, the instant
 * (the time stamp of the event's `.ics`) and today in the club's time zone (the next anniversary of
 * a date rule counts from it).
 */
type ContentDeps = Readonly<{
	db: Db;
	storage: ObjectStorage | null;
	appOrigin: string;
	now: Date;
	today: string;
}>;

/** What every test mail's subject starts with. */
const SUBJECT_PREFIX = '[Test] ';

/**
 * The address of the signed-in user.
 *
 * @param db The database.
 * @param userId The user.
 * @returns The address.
 * @throws {Error} When the user does not exist; a session has one.
 */
async function ownAddress(db: Db, userId: string): Promise<string> {
	const found = await findUserById(db, userId);
	if (found === null) throw new Error('The user of the session does not exist.');
	return found.email;
}

/**
 * Checks that the files fit the occasion: in an invoice occasion they are the user's own, one per
 * type at most, like those a confirmation takes.
 *
 * @param chosen The free files the test mail names.
 * @param actor Who tests.
 * @param occasion The occasion.
 * @throws {WaveAttachmentsGoneError} When they do not fit.
 */
function assertFit(
	chosen: readonly WaveAttachment[],
	actor: Principal,
	occasion: Readonly<Pick<OccasionRecord, 'trigger'>>,
): void {
	if (occasion.trigger === 'invoice' && !testFilesFit(chosen, actor.userId)) {
		throw new WaveAttachmentsGoneError();
	}
}

/**
 * The files of the flow, read from the storage. In an invoice occasion they are the user's own
 * free files, one per type at most, like those a confirmation takes (Design 8.6, ruling R10).
 *
 * @param deps The database and the storage.
 * @param actor Who tests.
 * @param occasion The occasion.
 * @param ids The attachments the flow chose.
 * @returns The files.
 * @throws {WaveAttachmentsGoneError} When a file is no free attachment of the occasion (in an
 *   invoice occasion: no file of the user's own, or too many of one type) or its object is gone.
 * @throws {StorageNotConfiguredError} When there are files but no storage.
 */
// oxlint-disable-next-line max-params -- the dependencies, the user, the occasion and the files
async function filesOf(
	deps: ContentDeps,
	actor: Principal,
	occasion: Readonly<OccasionRecord>,
	ids: readonly string[],
): Promise<MailAttachment[]> {
	const chosen = await freeAttachments(deps.db, occasion.id, ids, false);
	assertFit(chosen, actor, occasion);
	if (chosen.length === 0) return [];
	if (deps.storage === null) throw new StorageNotConfiguredError();
	const { areaId } = occasion;
	const records = chosen.map(({ id, name, size, type }) => ({
		areaId,
		id,
		name,
		size,
		type,
		waveId: null,
	}));
	try {
		return await readAttachments(deps.storage, records);
	} catch (error) {
		if (error instanceof AttachmentMissingError) throw new WaveAttachmentsGoneError();
		throw error;
	}
}

/**
 * The values of the contact an invoice test mail is for: its preview values and the invoice's.
 *
 * @param db The database.
 * @param contactId The contact; a partner.
 * @param invoice The invoice values.
 * @returns The invoice values by placeholder key.
 * @throws {ContactNotFoundError} When the contact is gone or no partner.
 */
async function invoiceOfContact(
	db: Db,
	contactId: string,
	invoice: Readonly<InvoiceValuesInput> | undefined,
): Promise<Map<string, string>> {
	const partner = await partnerOf(db, contactId);
	if (invoice === undefined || partner === undefined) throw new ContactNotFoundError();
	return invoiceValues(invoice);
}

/** The problem of a compiled template, as `compileFor` gives it. */
type CompiledProblem = Awaited<ReturnType<typeof compileFor>>['problem'];

/**
 * The refusal of a test mail whose template cannot go out.
 *
 * @param problem The problem of the compiled template.
 * @returns `eventMissing` when the template needs an event the flow did not give, else `compile`.
 */
function templateRefusal(problem: CompiledProblem): RefusedTestMail {
	return { refused: problem === 'eventMissing' ? 'eventMissing' : 'compile' };
}

/**
 * The template filled for the contact, with the occasion values of a date rule or the values of an
 * invoice and the test unsubscribe link in its slot; the event of a manual flow is compiled in.
 *
 * @param deps The database, the origin of the app and today.
 * @param actor Who tests; the values are those the user may see.
 * @param occasion The occasion.
 * @param fill The contact, the link (null for an occasion without the link), the invoice and the
 *   event.
 * @param fill.contactId The contact.
 * @param fill.link The link, or null.
 * @param fill.invoice The invoice values of an invoice occasion.
 * @param fill.event The checked event of a manual flow, or null.
 * @returns Subject, HTML and text, or why there are none.
 * @throws {ContactNotFoundError} When the contact is gone, or is no member for a date rule.
 */
// oxlint-disable-next-line max-params -- the dependencies, the user, the occasion and the fill
async function filledFor(
	deps: Omit<ContentDeps, 'storage'>,
	actor: Principal,
	occasion: Readonly<OccasionRecord>,
	fill: Readonly<{
		contactId: string;
		link: string | null;
		invoice: Readonly<InvoiceValuesInput> | undefined;
		event: WaveEvent | null;
	}>,
): Promise<{ content: FilledMail } | RefusedTestMail> {
	const { appOrigin, db, today } = deps;
	const ofOccasion =
		occasion.trigger === 'invoice'
			? await invoiceOfContact(db, fill.contactId, fill.invoice)
			: await memberOccasionValues(db, occasion, fill.contactId, today);
	const template = await compileFor(db, actor, { ...occasion, event: fill.event }, appOrigin);
	if (template.mail === null) return templateRefusal(template.problem);
	const contact = await previewValues(
		db,
		actor,
		template.templateId,
		fill.contactId,
		template.salutationTexts,
	);
	if (contact === null) throw new ContactNotFoundError();
	const values = new Map([...Object.entries(contact), ...ofOccasion]);
	if (fill.link !== null) values.set(UNSUBSCRIBE_URL_KEY, fill.link);
	const filled = fillMail(template.mail, values);
	return filled.ok ? { content: filled.mail } : { keys: filled.missing, refused: 'missing' };
}

/**
 * The test mail as a provider takes it: from the sender (its reply address, no archive copy), to
 * the user, with a fresh Message-ID and idempotency key.
 *
 * @param sender The sender.
 * @param content The filled mail, the link, the files and the user's address.
 * @returns The mail.
 */
function outgoingTestMail(
	sender: Readonly<SenderSummary>,
	content: Readonly<{
		filled: Readonly<FilledMail>;
		link: string | null;
		files: readonly MailAttachment[];
		to: string;
	}>,
): OutgoingMail {
	const { filled, files, link, to } = content;
	return {
		attachments: files,
		bcc: null,
		from: { address: sender.email, name: sender.displayName },
		html: filled.html,
		idempotencyKey: crypto.randomUUID(),
		kind: 'regular',
		listUnsubscribe: link,
		messageId: newMessageId(sender.email),
		replyTo: sender.replyTo,
		subject: `${SUBJECT_PREFIX}${filled.subject}`,
		text: filled.text,
		to,
	};
}

/**
 * Builds the test mail of a flow or of an occasion with a date rule.
 *
 * @param deps The database, the storage, the origin of the app, the instant and today.
 * @param actor Who tests; the mail goes to their address.
 * @param occasion The occasion.
 * @param input The contact, the files, and the invoice or the event.
 * @param input.contactId The contact whose values fill the mail.
 * @param input.attachmentIds The files of the flow.
 * @param input.invoice The invoice values of an invoice occasion.
 * @param input.event The checked event of a manual flow, or null.
 * @returns The mail with its sender, or why there is none.
 * @throws {ContactNotFoundError} When the contact is gone, or is no member for a date rule.
 * @throws {WaveAttachmentsGoneError} When a file of the flow is gone.
 * @throws {SenderNotFoundError} When the occasion's sender is gone.
 */
// oxlint-disable-next-line max-params -- the dependencies, the user, the occasion and the input
async function buildTestMail(
	deps: ContentDeps,
	actor: Principal,
	occasion: Readonly<OccasionRecord>,
	input: Readonly<{
		contactId: string;
		attachmentIds: readonly string[];
		invoice?: InvoiceValuesInput;
		event: WaveEvent | null;
	}>,
): Promise<BuiltTestMail | RefusedTestMail> {
	const { appOrigin, db } = deps;
	const link =
		occasion.unsubscribe && occasion.trigger !== 'invoice'
			? `${appOrigin}${TEST_UNSUBSCRIBE_PATH}`
			: null;
	const filled = await filledFor(deps, actor, occasion, {
		contactId: input.contactId,
		event: input.event,
		invoice: input.invoice,
		link,
	});
	if ('refused' in filled) return filled;
	const sender = await loadSender(db, occasion.senderId);
	if (sender === null) throw new SenderNotFoundError();
	const files = [
		...(await filesOf(deps, actor, occasion, input.attachmentIds)),
		...testMailEventFiles(input.event, appOrigin, deps.now),
	];
	const to = await ownAddress(db, actor.userId);
	return { mail: outgoingTestMail(sender, { files, filled: filled.content, link, to }), sender };
}

export { buildTestMail, ownAddress };
export type { BuiltTestMail, ContentDeps, RefusedTestMail, TestMailRefusal };
