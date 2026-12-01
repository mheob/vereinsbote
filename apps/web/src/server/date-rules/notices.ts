/*
 * The tick step of the date rules' notices to the responsibles of the areas (Design 9.3–9.5): the
 * Sunday preview, later the warnings. Its parts run one after another and use the database and the
 * system mailer of the tick. No part starts past the tick's deadline; what is left follows with
 * the next tick. A failing part does not stop the others: it is logged by its codes, and the
 * step reports the failures at its end. The step comes last in the tick, after the sending
 * warnings.
 */
import { tickMailer } from '@/server/contacts/stale-import';
import { errorLabelWithCause } from '@/server/error-label';
import type { SystemMailer } from '@/server/mail/system-mailer';
import type { TickContext, TickStep } from '@/server/tick/tick';

import { sendSundayPreviews } from './preview-mail';

/** One part of the notices: it mails the responsibles of the areas that need it. */
type NoticePart = (
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
) => Promise<void>;

/** The parts, in order. */
const NOTICE_PARTS: readonly NoticePart[] = [sendSundayPreviews];

/**
 * Runs one part; a failure is logged by its codes and returned.
 *
 * @param part The part.
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns The failure, or null.
 */
async function tryPart(
	part: NoticePart,
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<Readonly<{ error: unknown }> | null> {
	try {
		await part(ctx, mailer);
		return null;
	} catch (error) {
		// oxlint-disable-next-line no-console -- the codes only; a part names its areas' failures itself
		console.error('date rule notice failed', errorLabelWithCause(error));
		return { error };
	}
}

/**
 * The end of a run of the parts: the failures thrown together, or whether work is left.
 *
 * @param failures The failures of the parts.
 * @param moreWork Whether the deadline left parts to run.
 * @returns Whether work is left.
 * @throws {AggregateError} When parts failed.
 */
function settled(failures: readonly unknown[], moreWork: boolean): { moreWork: boolean } {
	if (failures.length > 0) throw new AggregateError(failures, 'A date rule notice failed.');
	return { moreWork };
}

/**
 * Runs the parts one after another, none past the deadline.
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns Whether the deadline left parts to run.
 * @throws {AggregateError} When parts failed.
 */
async function runParts(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<{ moreWork: boolean }> {
	const failures: unknown[] = [];
	for (const part of NOTICE_PARTS) {
		if (ctx.now().getTime() >= ctx.deadline) return settled(failures, true);
		// oxlint-disable-next-line no-await-in-loop -- one part after another, within the deadline
		const failure = await tryPart(part, ctx, mailer);
		if (failure !== null) failures.push(failure.error);
	}
	return settled(failures, false);
}

/**
 * Makes the step.
 *
 * @param deps The mailer; the tick's system mailer by default (tests pass a capturing one).
 * @param deps.mailer Makes the mailer from the tick's context.
 * @returns The `date-rule-notices` tick step.
 */
function createDateRuleNoticesStep(
	deps: Readonly<{ mailer?: (ctx: TickContext) => SystemMailer }> = {},
): TickStep {
	const createMailer = deps.mailer ?? tickMailer;
	return {
		name: 'date-rule-notices',
		run: async (ctx) => runParts(ctx, createMailer(ctx)),
	};
}

/** The step of every tick, with the tick's system mailer. */
const dateRuleNotices: TickStep = createDateRuleNoticesStep();

export { createDateRuleNoticesStep, dateRuleNotices };
