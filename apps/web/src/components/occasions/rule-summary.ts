/*
 * The date rule of an occasion in words (Design 6.5): „Geburtstag: ab 30 alle 10 Jahre, außerdem
 * 25 und 75“, the time and group it sends at and to, and the short form of the trigger in the list.
 * Pure, so the pages and the tests share it.
 */
import type { Translate } from '@/i18n/translate';
import type { DateRule } from '@/server/date-rules/rule';
import type { DocumentType } from '@/server/invoices/limits';
import type { OccasionDateRule } from '@/server/occasions/occasions';

/**
 * Numbers as a list in words: „25“, „25 und 75“, „18, 30 und 50“.
 *
 * @param values The numbers, at least one.
 * @param t Translates.
 * @returns The list.
 */
function listOf(values: readonly number[], t: Translate): string {
	const lastIndex = values.length - 1;
	const last = values[lastIndex];
	if (last === undefined) return '';
	if (lastIndex === 0) return String(last);
	return t('occasions.rule.list', { head: values.slice(0, lastIndex).join(', '), last });
}

/**
 * The series of a rule in words: „ab 30 alle 10 Jahre“, „ab 18 jedes Jahr“.
 *
 * @param start The first years.
 * @param step The years between two mails.
 * @param t Translates.
 * @returns The series.
 */
function seriesOf(start: number, step: number, t: Translate): string {
	return step === 1
		? t('occasions.rule.seriesYearly', { start })
		: t('occasions.rule.series', { start, step });
}

/**
 * A date rule in words: the field, the series and the single values.
 *
 * @param rule The checked rule.
 * @param t Translates.
 * @returns E.g. „Geburtstag: ab 30 alle 10 Jahre, außerdem 25 und 75“.
 */
function ruleSummary(rule: Readonly<DateRule>, t: Translate): string {
	const field = t(`occasions.dateField.${rule.field}`);
	const values = rule.values.length === 0 ? null : listOf(rule.values, t);
	let text = values ?? '';
	if (rule.start !== null && rule.step !== null) {
		const series = seriesOf(rule.start, rule.step, t);
		text = values === null ? series : t('occasions.rule.also', { series, values });
	}
	return t('occasions.rule.summary', { field, rule: text });
}

/**
 * When and to whom a date rule sends, in words.
 *
 * @param rule The time of day and the group of the rule.
 * @param t Translates.
 * @returns E.g. „Um 08:00 Uhr an alle Mitglieder.“
 */
function ruleTiming(
	rule: Readonly<Pick<OccasionDateRule, 'group' | 'sendTime'>>,
	t: Translate,
): string {
	return rule.group === null
		? t('occasions.rule.timing', { time: rule.sendTime })
		: t('occasions.rule.timingGroup', { group: rule.group, time: rule.sendTime });
}

/**
 * The trigger of an occasion in the list: „Manuell“, „Rechnungen“ or „Gutschriften“, or the field of
 * its date rule and whether it is switched on („Geburtstag, ein“).
 *
 * @param occasion The date rule and document type of the occasion and since when it is on.
 * @param occasion.activeSince The club day it was switched on; null while it is off.
 * @param occasion.dateRule The date rule; null for a manual or an invoice occasion.
 * @param occasion.documentType The document type of an invoice occasion; null for the others.
 * @param t Translates.
 * @returns The short form.
 */
function triggerText(
	occasion: Readonly<{
		activeSince: string | null;
		dateRule: Readonly<Pick<DateRule, 'field'>> | null;
		documentType: DocumentType | null;
	}>,
	t: Translate,
): string {
	if (occasion.documentType !== null) return t(`occasions.trigger.${occasion.documentType}`);
	if (occasion.dateRule === null) return t('occasions.trigger.manual');
	const field = t(`occasions.dateField.${occasion.dateRule.field}`);
	return occasion.activeSince === null
		? t('occasions.triggerShort.off', { field })
		: t('occasions.triggerShort.on', { field });
}

export { ruleSummary, ruleTiming, triggerText };
