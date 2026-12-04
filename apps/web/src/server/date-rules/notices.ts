/*
 * The tick step of the date rules' notices to the responsibles of the areas (Design 9.3–9.5): the
 * Sunday preview (`preview-mail.ts`), then the warnings about blocked and missed days
 * (`day-warnings.ts`) and about the members who got no mail because of their address
 * (`address-cases.ts`). The preview comes first, so the warnings know whom it named; last, the
 * markers of old previews are deleted (`prunePreviewMarkers`). The parts run one after another and
 * use the database and the system mailer of the tick. No part starts past the tick's deadline; a part that stopped at it reports more work, and what is left follows with
 * the next tick. A failing part does not stop the others: it is logged by its codes, and the step
 * reports the failures at its end. The step comes last in the tick, after the sending warnings.
 */
import { tickMailer } from '@/server/contacts/stale-import';
import { errorLabelWithCause } from '@/server/error-label';
import type { SystemMailer } from '@/server/mail/system-mailer';
import type { TickContext, TickStep } from '@/server/tick/tick';

import { warnAddressCases } from './address-cases';
import { warnBlockedDays, warnMissedDays } from './day-warnings';
import { prunePreviewMarkers, sendSundayPreviews } from './preview-mail';

/**
 * One part of the notices: it mails the responsibles of the areas that need it (or cleans up after
 * them), within the tick's deadline, and says whether the deadline left work.
 */
type NoticePart = (
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
) => Promise<{ moreWork: boolean }>;

/** The parts, in order. */
const NOTICE_PARTS: readonly NoticePart[] = [
	sendSundayPreviews,
	warnBlockedDays,
	warnMissedDays,
	warnAddressCases,
	prunePreviewMarkers,
];

/**
 * Runs one part; a failure is logged by its codes and returned.
 *
 * @param part The part.
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns Whether the part left work, or its failure.
 */
async function tryPart(
	part: NoticePart,
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<Readonly<{ moreWork: boolean }> | Readonly<{ error: unknown }>> {
	try {
		return await part(ctx, mailer);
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
 * @param moreWork Whether the deadline left work.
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
 * @param parts The parts, in order.
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns Whether the deadline left work: parts not run, or work a part left.
 * @throws {AggregateError} When parts failed.
 */
async function runParts(
	parts: readonly NoticePart[],
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<{ moreWork: boolean }> {
	const failures: unknown[] = [];
	let moreWork = false;
	for (const part of parts) {
		if (ctx.now().getTime() >= ctx.deadline) return settled(failures, true);
		// oxlint-disable-next-line no-await-in-loop -- one part after another, within the deadline
		const outcome = await tryPart(part, ctx, mailer);
		if ('error' in outcome) failures.push(outcome.error);
		else moreWork ||= outcome.moreWork;
	}
	return settled(failures, moreWork);
}

/**
 * Makes the step.
 *
 * @param deps The mailer and the parts; by default the tick's system mailer and every part (tests
 *   pass a capturing mailer or their own parts).
 * @param deps.mailer Makes the mailer from the tick's context.
 * @param deps.parts The parts, in order.
 * @returns The `date-rule-notices` tick step.
 */
function createDateRuleNoticesStep(
	deps: Readonly<{
		mailer?: (ctx: TickContext) => SystemMailer;
		parts?: readonly NoticePart[];
	}> = {},
): TickStep {
	const createMailer = deps.mailer ?? tickMailer;
	const parts = deps.parts ?? NOTICE_PARTS;
	return {
		name: 'date-rule-notices',
		run: async (ctx) => runParts(parts, ctx, createMailer(ctx)),
	};
}

/** The step of every tick, with the tick's system mailer. */
const dateRuleNotices: TickStep = createDateRuleNoticesStep();

export { createDateRuleNoticesStep, dateRuleNotices };
export type { NoticePart };
