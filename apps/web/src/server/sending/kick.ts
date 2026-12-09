/*
 * The first mails of a wave sent at once (Design 8.7): a short run of the outbox after the response.
 */
import type { AppContext } from '@/platform/context';
import { openOwnDb } from '@/platform/context';
import { invocationBudget } from '@/platform/subrequests';
import { kickSteps } from '@/server/tick/steps';

import { kickOutbox, kickRun } from './outbox-step';

/**
 * Starts the first mails of a wave sent at once in the background: a short run of the outbox on a
 * database of its own, with the subrequests of this invocation. The confirmations of the send flow
 * and of the invoice flow call it; only from inside a handler.
 *
 * @param context The app context of the request.
 */
function kickAfterConfirmation(
	context: Readonly<Pick<AppContext, 'env' | 'platform' | 'storage'>>,
): void {
	const { env, platform, storage } = context;
	kickOutbox(
		platform,
		kickRun({
			env,
			openDb: async () => openOwnDb(env),
			steps: kickSteps,
			storage,
			subrequests: invocationBudget(platform.name),
		}),
	);
}

export { kickAfterConfirmation };
