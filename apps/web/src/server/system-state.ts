import { eq } from 'drizzle-orm';

import type { Db } from './db/client';
import { systemState } from './db/schema';

type StateKey =
	/**
	 * The Sunday preview of an area (`date_rule_preview:<areaId>:<Sunday>`, `preview-mail.ts`): sent
	 * or claimed, with the members it named as „bitte anders gratulieren“.
	 */
	| `date_rule_preview:${string}`
	/** When a Sunday preview that reached nobody may be tried again, by area. */
	| 'date_rule_preview_retry'
	/**
	 * When a warning of the date rules to the responsibles that reached nobody may be tried again, by
	 * warning (`problem:<occasionId>:<day>`, `missed:<occasionId>`, `address:<areaId>`).
	 */
	| 'date_rule_warning_retry'
	/** Where the next bounce check of a Graph sender starts (`graph-step.ts`). */
	| `graph_bounces_since:${string}`
	| 'last_tick'
	/** The club day (`YYYY-MM-DD`) on which the retention step last finished all its tasks. */
	| 'retention_day'
	| 'sending_digest_day'
	| 'sending_disturbance_warned'
	| 'sending_secret_warned'
	| 'sending_warning_retry'
	| 'sending_webhook_secret_warned'
	| 'setup_completed_at'
	| 'setup_session_opened_at'
	| 'stale_import_retry_at'
	| 'stale_import_warned_at'
	| 'tick_lock';

/** The prefix of every Graph sender's bounce marker key; the sender's id follows. */
const BOUNCE_MARKER_PREFIX = 'graph_bounces_since:';

/**
 * The key of a Graph sender's bounce marker (`graph-step.ts`). It lives here, so deleting a sender
 * can remove the marker without importing the tick step.
 *
 * @param senderId The sender.
 * @returns The key.
 */
function markerKey(senderId: string): StateKey {
	return `${BOUNCE_MARKER_PREFIX}${senderId}`;
}

/**
 * Reads a state value.
 *
 * @param db The database.
 * @param key The state key.
 * @returns The stored value, or null when the key was never set.
 */
async function getState<T>(db: Db, key: StateKey): Promise<T | null> {
	const [row] = await db.select().from(systemState).where(eq(systemState.key, key));
	// The caller names the shape it stored under this key.
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- jsonb has no static type
	return row ? (row.value as T) : null;
}

/**
 * Stores a state value, replacing an existing one.
 *
 * @param db The database.
 * @param key The state key.
 * @param value Any JSON-serializable value.
 */
async function setState(db: Db, key: StateKey, value: unknown): Promise<void> {
	await db
		.insert(systemState)
		.values({ key, value })
		.onConflictDoUpdate({
			set: { updatedAt: new Date(), value },
			target: systemState.key,
		});
}

/**
 * Removes a state value, as if it had never been set.
 *
 * @param db The database.
 * @param key The state key.
 */
async function clearState(db: Db, key: StateKey): Promise<void> {
	await db.delete(systemState).where(eq(systemState.key, key));
}

export { BOUNCE_MARKER_PREFIX, clearState, getState, markerKey, setState };
export type { StateKey };
