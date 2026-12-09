/*
 * What the page of the invoice flow loads (Design 8) and what it asks besides: the occasion, its
 * template with what the browser's preview compiles it from and the problem it has (shown on
 * opening, Design 6.1), the invoice values the template needs, the user's free files of the
 * occasion (the notice „Verwerfen“, 8.1), whether the user may create partners (6.2) and the flow's
 * key (ruling R19); and one partner with the values the preview shows. Everything needs `send` in the occasion's area and
 * the contact list (`invoiceOccasion`); an archived occasion and any other trigger are not found.
 */
import type { Brand } from '@/mail/brand/brand-schema';
import { freeAttachmentsOf } from '@/server/attachments/attachments';
import { loadContactAccess } from '@/server/contacts/access';
import type { Db } from '@/server/db/client';
import type { Env } from '@/server/env';
import type { Principal } from '@/server/permissions/principal';
import type { ConnectionKind } from '@/server/sending/connections';
import { SenderNotFoundError } from '@/server/sending/errors';
import { loadSender } from '@/server/sending/senders';
import type { PreviewTemplate } from '@/server/templates/editor-data';
import { loadTemplateEditorData, previewTemplateOf } from '@/server/templates/editor-data';
import type { EditorPlaceholder } from '@/server/templates/editor-placeholders';
import { previewValues } from '@/server/templates/preview-values';
import { getTemplate } from '@/server/templates/templates';
import type { TemplateProblem } from '@/server/waves/compile-template';
import { currentFlowRequestId, deriveFlowKey } from '@/server/waves/flow-key';
import { ownAddress } from '@/server/waves/test-mail-content';
import { compileFor } from '@/server/waves/waves';

import { requiredInvoiceKeys } from './confirm';
import type { DocumentType } from './limits';
import type { PartnerChoice } from './suggest';
import { choicesOf, invoiceOccasion } from './suggest';

interface InvoiceFlowPage {
	readonly occasion: Readonly<{
		id: string;
		name: string;
		areaId: string;
		documentType: DocumentType;
	}>;
	/**
	 * The key of the flow (ruling R19): the same for every page of this user and occasion until
	 * the occasion has a new wave.
	 */
	readonly requestId: string;
	/** The template as the browser's preview compiles it (`mailSourceOf`). */
	readonly template: PreviewTemplate;
	readonly brand: Brand;
	/** The placeholders of the area, to name a value. */
	readonly placeholders: readonly EditorPlaceholder[];
	/** Why the template cannot go out for the occasion; null when it can. */
	readonly problem: TemplateProblem | null;
	/** The `invoice.*` keys the template needs a value for, sorted; none with a problem. */
	readonly requiredKeys: readonly string[];
	/** The ids of the free files of the occasion the user uploaded (a run left unconfirmed). */
	readonly ownFreeFileIds: readonly string[];
	/** Whether the user may create and edit partners (`edit` in the partners' area). */
	readonly mayCreatePartner: boolean;
	/** The sender as „Anzeigename <adresse>“ and its provider. */
	readonly sender: Readonly<{ label: string; provider: ConnectionKind }>;
	/** Where the test mail goes: the user's own address. */
	readonly ownAddress: string;
	/** The origin of the app, for the preview's image addresses. */
	readonly appOrigin: string;
}

/** A partner of an invoice with the values the preview shows for it. */
interface InvoicePartner {
	readonly partner: PartnerChoice;
	/** The placeholder values of the partner the user may see (`previewValues`). */
	readonly values: Readonly<Record<string, string>>;
}

/**
 * Loads the page of the invoice flow. Runs several queries: never inside a transaction.
 *
 * @param db The database.
 * @param actor Who sends; needs `send` in the occasion's area and the contact list.
 * @param occasionId The occasion.
 * @param env The environment: the app's origin and the secret of the flow keys.
 * @returns The page.
 * @throws {OccasionNotFoundError} When the occasion is gone, unreadable, no invoice occasion or
 *   archived.
 * @throws {ForbiddenError} Without `send` in the area or without the contact list.
 */
// oxlint-disable-next-line max-params -- the database, the user, the occasion and the environment
async function loadInvoiceFlowPage(
	db: Db,
	actor: Principal,
	occasionId: string,
	env: Readonly<Pick<Env, 'appSecret' | 'appUrl'>>,
): Promise<InvoiceFlowPage> {
	const appOrigin = env.appUrl.origin;
	const access = await loadContactAccess(db, actor);
	const occasion = await invoiceOccasion(db, actor, occasionId, access);
	const editor = await loadTemplateEditorData(db, actor, occasion.templateId, appOrigin);
	const { mail, problem } = await compileFor(db, actor, { ...occasion, event: null }, appOrigin);
	const sender = await loadSender(db, occasion.senderId);
	if (sender === null) throw new SenderNotFoundError();
	const files = await freeAttachmentsOf(db, occasion.id, actor.userId);
	const flowKey = await deriveFlowKey(env.appSecret);
	return {
		appOrigin,
		brand: editor.brand,
		mayCreatePartner: access.canManage.partner,
		occasion: {
			areaId: occasion.areaId,
			documentType: occasion.documentType ?? 'invoice',
			id: occasion.id,
			name: occasion.name,
		},
		ownAddress: await ownAddress(db, actor.userId),
		ownFreeFileIds: files.filter(({ own }) => own).map(({ id }) => id),
		placeholders: editor.placeholders,
		problem,
		requestId: await currentFlowRequestId(db, flowKey, {
			occasionId: occasion.id,
			userId: actor.userId,
		}),
		requiredKeys: problem === null && mail !== null ? requiredInvoiceKeys(mail) : [],
		sender: { label: `${sender.displayName} <${sender.email}>`, provider: sender.connectionKind },
		template: previewTemplateOf(editor),
	};
}

/**
 * One partner of an invoice with the values the preview shows: base fields, its invoice address
 * and block, and the placeholder values the user may see.
 *
 * @param db The database.
 * @param actor Who sends.
 * @param occasionId The invoice occasion.
 * @param contactId The partner.
 * @returns The partner; null for a member or a contact that is gone.
 * @throws {OccasionNotFoundError} See `invoiceOccasion`.
 * @throws {ForbiddenError} See `invoiceOccasion`.
 */
// oxlint-disable-next-line max-params -- the database, the user, the occasion and the partner
async function invoicePartner(
	db: Db,
	actor: Principal,
	occasionId: string,
	contactId: string,
): Promise<InvoicePartner | null> {
	const occasion = await invoiceOccasion(db, actor, occasionId);
	const [partner] = await choicesOf(db, [contactId]);
	if (partner === undefined) return null;
	const template = await getTemplate(db, actor, occasion.templateId);
	const values = await previewValues(db, actor, template.id, contactId, template.salutationTexts);
	return values === null ? null : { partner, values };
}

export { invoicePartner, loadInvoiceFlowPage };
export type { InvoiceFlowPage, InvoicePartner };
