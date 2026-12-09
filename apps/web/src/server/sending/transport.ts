/*
 * The seam between the outbox and a mail provider. Pure types and two helpers: it runs on Node,
 * on Vercel and on Workers.
 */
import type { ICS_CONTENT_TYPE } from '@/server/events/ics';

/** The types of a stored file (`storeAttachment`). */
type StoredAttachmentType = 'application/pdf' | 'image/jpeg' | 'image/png' | 'application/xml';

/** The types of a mail's file: a stored one, or the `.ics` of a wave's event (sub-plan 6b). */
type AttachmentType = StoredAttachmentType | typeof ICS_CONTENT_TYPE;

interface MailAttachment {
	readonly filename: string;
	readonly contentType: AttachmentType;
	readonly bytes: Uint8Array;
}

interface OutgoingMail {
	/** `system`: Graph JSON without a stored copy, no archive copy. */
	readonly kind: 'regular' | 'system';
	readonly from: Readonly<{ address: string; name: string }>;
	readonly replyTo: string | null;
	readonly to: string;
	readonly bcc: string | null;
	readonly subject: string;
	readonly html: string;
	readonly text: string;
	readonly messageId: string;
	/** A URL; it also sets `List-Unsubscribe-Post`. */
	readonly listUnsubscribe: string | null;
	readonly attachments: readonly MailAttachment[];
	readonly idempotencyKey: string | null;
}

/**
 * `uncertain`: the request went out and the outcome is unknown (a time-out, a network error or a
 * server error after sending); the mail may be on its way and is never resent automatically.
 */
type SendFailureClass = 'transient' | 'rejected' | 'unauthorized' | 'quota' | 'uncertain';

type SendResult =
	| { ok: true; providerId: string | null }
	| { ok: false; failure: SendFailureClass; code: string; retryAfterMs: number | null };

interface BounceReport {
	readonly reportId: string;
	readonly originalMessageId: string;
	readonly hard: boolean;
	readonly receivedAt: Date;
}

interface Transport {
	readonly send: (mail: Readonly<OutgoingMail>) => Promise<SendResult>;
	/**
	 * How long after the first attempt of a mail a retry with its idempotency key is still safe
	 * (Resend; ruling R7). Absent for a provider without keys (Graph), which answers `uncertain`
	 * instead of `transient` when a mail may have gone.
	 */
	readonly idempotencyTrustedMs?: number;
	/** Graph: fetch a token. Resend: `null`. */
	readonly probe: (() => Promise<SendResult>) | null;
	readonly fetchBounces:
		| ((
				since: Date | null,
				limit: number,
		  ) => Promise<{ reports: BounceReport[]; until: Date | null }>)
		| null;
}

const RANDOM_BYTES = 16;
const MS_PER_SECOND = 1000;

/**
 * Makes a Message-ID: 22 base64url characters (16 random bytes) and the domain of the sender.
 *
 * @param senderAddress The sender's address.
 * @returns The id with angle brackets.
 */
function newMessageId(senderAddress: string): string {
	const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES));
	const random = btoa(String.fromCodePoint(...bytes))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');
	const domain = senderAddress.slice(senderAddress.lastIndexOf('@') + 1);
	return `<${random}@${domain}>`;
}

const SECONDS = /^\d+$/u;
const HTTP_DATE = /^[A-Za-z]{3}, /u;

/**
 * Reads `Retry-After`, either seconds or an HTTP date.
 *
 * @param headers The response headers.
 * @param now The current time.
 * @returns The wait in milliseconds (never negative), or `null` without a usable header.
 */
function retryAfterMs(headers: Headers, now: Date): number | null {
	const value = headers.get('retry-after')?.trim() ?? '';
	if (value === '') return null;
	if (SECONDS.test(value)) return Number(value) * MS_PER_SECOND;
	const at = HTTP_DATE.test(value) ? Date.parse(value) : Number.NaN;
	return Number.isNaN(at) ? null : Math.max(0, at - now.getTime());
}

export { newMessageId, retryAfterMs };
export type {
	AttachmentType,
	BounceReport,
	MailAttachment,
	OutgoingMail,
	SendFailureClass,
	SendResult,
	StoredAttachmentType,
	Transport,
};
