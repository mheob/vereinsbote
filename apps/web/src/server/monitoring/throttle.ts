type Lane = 'browser' | 'server';

interface Throttle {
	/**
	 * Whether an event may go out now. A `true` answer records it; a `false` one changes nothing.
	 *
	 * @param lane The lane of the event; each lane has its own per-minute limit.
	 * @param key The identity of the error; the same key goes out once per window.
	 */
	readonly allow: (lane: Lane, key: string) => boolean;
}

const DEFAULT_WINDOW_MS = 3_600_000;
const DEFAULT_PER_MINUTE = 30;
const DEFAULT_MAX_KEYS = 500;
const MINUTE_MS = 60_000;

/**
 * The throttle of the error monitoring (design 7.4): the same key at most once per window, at
 * most `perMinute` events per minute and lane, at most `maxKeys` keys in memory (the oldest
 * is forgotten first).
 *
 * @param options The clock and the limits.
 * @returns A throttle holding its own state, meant to live as long as the isolate.
 */
function createThrottle(
	options: Readonly<{ now: () => number; windowMs?: number; perMinute?: number; maxKeys?: number }>,
): Throttle {
	const {
		now,
		windowMs = DEFAULT_WINDOW_MS,
		perMinute = DEFAULT_PER_MINUTE,
		maxKeys = DEFAULT_MAX_KEYS,
	} = options;
	// A Map keeps insertion order, and every key is inserted fresh (deleted first), so the
	// first entry is always the oldest.
	const seen = new Map<string, number>();
	const sent: Record<Lane, number[]> = { browser: [], server: [] };

	function forgetOldest(): void {
		while (seen.size > maxKeys) {
			const oldest = seen.keys().next();
			if (oldest.done === true) return;
			seen.delete(oldest.value);
		}
	}

	function withinMinute(lane: Lane, time: number): boolean {
		sent[lane] = sent[lane].filter((at) => at > time - MINUTE_MS);
		return sent[lane].length < perMinute;
	}

	return {
		allow: (lane, key) => {
			const time = now();
			const id = `${lane}:${key}`;
			const last = seen.get(id);
			if (last !== undefined && time - last < windowMs) return false;
			if (!withinMinute(lane, time)) return false;
			sent[lane].push(time);
			seen.delete(id);
			seen.set(id, time);
			forgetOldest();
			return true;
		},
	};
}

export { createThrottle };
export type { Lane, Throttle };
