/*
 * Fixtures of the retention task tests: a context with a six-month send log period. For tests only.
 */
import type { Db } from '@/server/db/client';
import { testEnv } from '@/server/sending/testing';
import type { ObjectStorage } from '@/server/storage/storage';

import type { RetentionContext } from './retention-step';

const HOUR_MS = 3_600_000;

interface ContextOptions {
	/** The clock of the run; `2027-06-30` noon UTC by default. */
	readonly now?: Date;
	/** The club day of the run; `2027-06-30` by default. */
	readonly today?: string;
	readonly deadline?: number;
	readonly record?: (count: number) => void;
	/** The object storage; none by default. */
	readonly storage?: ObjectStorage | null;
}

/**
 * A context for a retention task with a send log period of six months.
 *
 * @param db The database.
 * @param options The clock, the club day, the deadline, the recorder and the storage.
 * @returns The context.
 */
function retentionContext(db: Db, options: Readonly<ContextOptions> = {}): RetentionContext {
	const now = options.now ?? new Date('2027-06-30T12:00:00Z');
	return {
		db,
		deadline: options.deadline ?? now.getTime() + HOUR_MS,
		env: testEnv(),
		months: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 },
		now: () => now,
		recordDeleted: options.record ?? (() => null),
		storage: options.storage ?? null,
		subrequests: null,
		today: options.today ?? '2027-06-30',
	};
}

export { retentionContext };
