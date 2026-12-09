/*
 * The checks before the tick makes the waves of an occasion with a date rule (Design 6.3, 8.1
 * step 1): its area still sees the date field, its template compiles without a user (German, with
 * or without the unsubscribe link as the occasion says, the brand values put in) and its sender is
 * still released to the area. None of them depends on the day, so a run checks an occasion once.
 * A problem blocks every due day of the run; the responsibles are warned about it (sub-plan 5b).
 */
import { and, eq } from 'drizzle-orm';

import type { CompiledMail } from '@/mail/render/compile';
import type { Db } from '@/server/db/client';
import { senderAreas } from '@/server/db/schema';
import type { OccasionRecord } from '@/server/occasions/occasions';
import { areaSeesField } from '@/server/occasions/occasions';
import { loadTemplate } from '@/server/templates/templates';
import type { CompiledTemplate } from '@/server/waves/compile-template';
import { compileTemplate } from '@/server/waves/compile-template';

/**
 * Why no wave of an occasion can be made, the code that blocks its days: the area no longer sees the field (`field`), the template does
 * not compile (`compile`) or lacks a required brand value (`missingBrand`), or the sender is no
 * longer released to the area (`senderNotReleased`).
 */
type DayProblem = 'compile' | 'field' | 'missingBrand' | 'senderNotReleased';

/** A template that compiled for the occasion: its mail is there and it has no problem. */
type ReadyTemplate = CompiledTemplate & { readonly mail: CompiledMail; readonly problem: null };

/**
 * Whether a sender is released to an area.
 *
 * @param db The database.
 * @param senderId The sender.
 * @param areaId The area.
 * @returns True when the release exists.
 */
async function isReleased(db: Db, senderId: string, areaId: string): Promise<boolean> {
	const [release] = await db
		.select({ senderId: senderAreas.senderId })
		.from(senderAreas)
		.where(and(eq(senderAreas.senderId, senderId), eq(senderAreas.areaId, areaId)));
	return release !== undefined;
}

/**
 * The compiled template, or why it cannot go out. A date rule never meets `occasionValues`; a
 * template that uses invoice values (`invoiceValues`) or event values (`eventValues`, which only a
 * manual wave fills), or places the unsubscribe link for an occasion without it, cannot go out
 * either and counts as `compile`.
 *
 * @param compiled What compiling gave.
 * @returns The ready template, or the problem.
 */
function readyOrProblem(
	compiled: Readonly<CompiledTemplate>,
): { mail: ReadyTemplate } | { problem: DayProblem } {
	if (compiled.problem === 'missingBrand') return { problem: 'missingBrand' };
	const { mail, problem } = compiled;
	if (mail === null || problem !== null) return { problem: 'compile' };
	return { mail: { ...compiled, mail, problem } };
}

/**
 * Checks an occasion with a date rule before its waves are made and compiles its template as they
 * send it: the area sees the field, the template compiles, the sender is released to the area
 * (Design 8.1, in this order). Once per occasion and run: no check depends on the day. Runs
 * queries at once: never inside a transaction.
 *
 * @param db The database.
 * @param occasion The occasion; it must have a date rule.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @returns The compiled template, or the first problem.
 * @throws {TypeError} For an occasion without a date rule: a programming error.
 */
async function checkOccasion(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	appOrigin: string,
): Promise<{ mail: ReadyTemplate } | { problem: DayProblem }> {
	const rule = occasion.dateRule;
	if (rule === null) throw new TypeError('Only an occasion with a date rule has days to run.');
	if (!(await areaSeesField(db, occasion.areaId, rule.field))) return { problem: 'field' };
	const template = await loadTemplate(db, occasion.templateId);
	const settings = { event: null, trigger: occasion.trigger, unsubscribe: occasion.unsubscribe };
	const compiled = readyOrProblem(await compileTemplate(db, template, settings, appOrigin));
	if ('problem' in compiled) return compiled;
	if (!(await isReleased(db, occasion.senderId, occasion.areaId))) {
		return { problem: 'senderNotReleased' };
	}
	return compiled;
}

export { checkOccasion };
export type { DayProblem, ReadyTemplate };
