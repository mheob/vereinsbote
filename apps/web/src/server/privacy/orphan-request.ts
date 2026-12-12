/*
 * What the page of orphaned entries takes from the browser: the page size, the most entries one
 * deletion takes, how a row names its entry (`OrphanRef`) and the schemas of both requests. No
 * server imports: the browser uses this module too.
 */
import { z } from 'zod';

import { CONTACT_KINDS } from '@/server/contacts/fields';

/** Entries per page of the view; „Alle angezeigten löschen“ sends at most one page. */
const ORPHANS_PAGE_SIZE = 100;

/** The most entries one deletion takes: one page. */
const MAX_ORPHAN_REFS = ORPHANS_PAGE_SIZE;

/** The last page a request may ask for, far beyond any club. */
const MAX_ORPHAN_PAGE = 10_000;

/** The longest address the app stores (`MAX_LENGTH.email` of the import). */
const MAX_EMAIL_LENGTH = 254;

/** The longest contact key: `email:` and an address. */
const MAX_CONTACT_KEY_LENGTH = MAX_EMAIL_LENGTH + 'email:'.length;

/**
 * How a row of the view names its entry for a deletion: a suppression and a bounce mark by their
 * key (and address), an opt-out by its id. The kind comes with the request.
 */
type OrphanRef =
	| { readonly type: 'suppression'; readonly contactKey: string }
	| { readonly type: 'optOut'; readonly id: string }
	| { readonly type: 'bounce'; readonly contactKey: string; readonly email: string };

const contactKeySchema = z.string().min(1).max(MAX_CONTACT_KEY_LENGTH);

const orphanRefSchema = z.discriminatedUnion('type', [
	z.object({ contactKey: contactKeySchema, type: z.literal('suppression') }),
	z.object({ id: z.uuid(), type: z.literal('optOut') }),
	z.object({
		contactKey: contactKeySchema,
		email: z.string().min(1).max(MAX_EMAIL_LENGTH),
		type: z.literal('bounce'),
	}),
]);

/** One page of the orphaned entries of a kind. */
const orphanPageRequest = z.object({
	kind: z.enum(CONTACT_KINDS),
	page: z.int().min(1).max(MAX_ORPHAN_PAGE),
});

/** The entries to delete: one to a page full, of one kind. */
const orphanDeletionRequest = z.object({
	kind: z.enum(CONTACT_KINDS),
	refs: z.array(orphanRefSchema).min(1).max(MAX_ORPHAN_REFS),
});

/**
 * The number of pages the entries fill; none fill one, empty page.
 *
 * @param total The number of entries.
 * @returns The pages.
 */
function orphanPageCount(total: number): number {
	return Math.max(1, Math.ceil(total / ORPHANS_PAGE_SIZE));
}

export {
	MAX_ORPHAN_REFS,
	orphanDeletionRequest,
	orphanPageCount,
	orphanPageRequest,
	ORPHANS_PAGE_SIZE,
};
export type { OrphanRef };
