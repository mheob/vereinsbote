/*
 * The template of an occasion compiled as its waves send it (Design 11.1): in German, with or
 * without the unsubscribe link as the occasion says. Needs no user, so the confirmation of a
 * wave, the test mail, the save of an occasion and the tick (sub-plan 5) share it. Only an
 * occasion with a date rule has occasion values (Design 7): a manual occasion and an invoice
 * occasion refuse a template that uses them (`occasionValues`). Only an invoice occasion has invoice
 * values (sub-plan 6): a manual occasion and one with a date rule refuse a template that uses them
 * (`invoiceValues`). Only a manual wave has an event (sub-plan 6b, Design 11.2): its values go into
 * the compiled mail like brand values; a manual wave without an event refuses a template that uses
 * them (`eventMissing`), an occasion with a date rule or of invoices always does (`eventValues`).
 * It lives apart from
 * `waves.ts` because `occasions.ts` checks a manual occasion's template with it, and `waves.ts`
 * imports `occasions.ts`.
 */
import type { SalutationTexts } from '@/mail/placeholders/salutation';
import type { CompiledMail, CompileFailure } from '@/mail/render/compile';
import { compileMail } from '@/mail/render/compile';
import { usesGroupValues } from '@/mail/render/group-slots';
import { getBrand } from '@/server/brand/brand';
import type { Db } from '@/server/db/client';
import type { WaveEvent } from '@/server/events/event';
import { eventValues } from '@/server/events/event';
import type { OccasionTrigger } from '@/server/occasions/limits';
import { templateMailSource } from '@/server/templates/sending-values';
import type { TemplateRecord } from '@/server/templates/templates';

/** Why a template cannot go out for an occasion. */
type TemplateProblem =
	| 'compile'
	| 'missingBrand'
	| 'occasionValues'
	| 'invoiceValues'
	| 'eventValues'
	| 'eventMissing'
	| 'unsubscribe';

/** The template of a wave, compiled at the confirmation. */
interface CompiledTemplate {
	readonly templateId: string;
	readonly templateVersion: number;
	readonly salutationTexts: SalutationTexts;
	/** Null when it cannot go out for the occasion; `problem` says why. */
	readonly mail: CompiledMail | null;
	readonly problem: TemplateProblem | null;
}

/** What `compileMail` gives, read only. */
type CompileOutcome =
	| Readonly<{ ok: true; mail: CompiledMail }>
	| Readonly<{ ok: false; missingBrand: readonly string[] }>
	| Readonly<{ ok: false; invalid: CompileFailure }>;

/** What of an occasion and its wave the compiled template depends on. */
interface CompileSettings {
	readonly trigger: OccasionTrigger;
	readonly unsubscribe: boolean;
	/** The event of a manual wave; null for none. Other triggers never put one in. */
	readonly event: WaveEvent | null;
}

/**
 * Why a compiled mail cannot go out for an occasion with this trigger.
 *
 * @param compiled What compiling gave.
 * @param trigger The trigger of the occasion.
 * @returns The problem, or null when the mail can go out.
 */
function problemOf(compiled: CompileOutcome, trigger: OccasionTrigger): TemplateProblem | null {
	if (!compiled.ok) {
		if ('missingBrand' in compiled) return 'missingBrand';
		return compiled.invalid === 'unsubscribe' ? 'unsubscribe' : 'compile';
	}
	if (trigger !== 'dateRule' && usesGroupValues(compiled.mail, 'occasion')) return 'occasionValues';
	if (trigger !== 'invoice' && usesGroupValues(compiled.mail, 'invoice')) return 'invoiceValues';
	// With its event a manual wave's mail has no event slot left: a slot means it has none.
	if (usesGroupValues(compiled.mail, 'event')) {
		return trigger === 'manual' ? 'eventMissing' : 'eventValues';
	}
	return null;
}

/**
 * Compiles a template as the waves of an occasion send it. Runs queries at once: never inside a
 * transaction.
 *
 * @param db The database.
 * @param template The template; read without a permission check by the caller's choice.
 * @param occasion Its trigger, whether its mails carry the unsubscribe link and the wave's event.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @returns The compiled template, or why it cannot go out.
 */
// oxlint-disable-next-line max-params -- the database, the template, the occasion and the origin
async function compileTemplate(
	db: Db,
	template: Readonly<TemplateRecord>,
	occasion: Readonly<CompileSettings>,
	appOrigin: string,
): Promise<CompiledTemplate> {
	const source = await templateMailSource(db, template, appOrigin);
	const { brand } = await getBrand(db);
	const { event, trigger } = occasion;
	const compiled = await compileMail(source, brand, appOrigin, 'de', {
		fixed: trigger === 'manual' && event !== null ? eventValues(event) : undefined,
		unsubscribe: occasion.unsubscribe,
	});
	const problem = problemOf(compiled, trigger);
	return {
		mail: compiled.ok && problem === null ? compiled.mail : null,
		problem,
		salutationTexts: template.salutationTexts,
		templateId: template.id,
		templateVersion: template.version,
	};
}

export { compileTemplate };
export type { CompiledTemplate, CompileSettings, TemplateProblem };
