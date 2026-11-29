/*
 * Overlapping occasions (Design 6.1): two occasions on the same date field are allowed, and a
 * member who fits both gets one mail per occasion. The form points this out when another
 * switched-on occasion of the same area follows the same field and their groups overlap: either
 * has no group, or both have the same. The loaders hand the form the switched-on rules
 * (`activeRules`); the form compares the rule as it is being edited (`overlappingNames`), the page
 * the stored one. Pure and free of value imports, so the browser shares it.
 */
import type { DateField } from '@/server/date-rules/limits';

import type { OccasionRecord } from './occasions';

/** What an occasion needs to tell whether its date rule is switched on. */
interface OverlapCandidate {
	readonly id: string;
	readonly name: string;
	readonly areaId: string;
	readonly activeSince: string | null;
	readonly archivedAt: Date | null;
	readonly dateRule: Readonly<
		Pick<NonNullable<OccasionRecord['dateRule']>, 'field' | 'group'>
	> | null;
}

/** The switched-on date rule of a live occasion, as the hint compares it. */
interface ActiveRule {
	readonly id: string;
	readonly name: string;
	readonly areaId: string;
	readonly field: DateField;
	/** Only the members of this group; null for every member. */
	readonly group: string | null;
}

/** The rule the hint is about: its occasion (none yet for a new one), area, field and group. */
interface RuleScope {
	readonly id: string | null;
	readonly areaId: string;
	readonly field: DateField;
	readonly group: string | null;
}

/**
 * The switched-on date rules among occasions: live, switched on, with a date rule.
 *
 * @param occasions The occasions.
 * @returns Their rules, in the order of the occasions.
 */
function activeRules(occasions: readonly Readonly<OverlapCandidate>[]): ActiveRule[] {
	return occasions.flatMap(({ activeSince, archivedAt, areaId, dateRule, id, name }) =>
		dateRule === null || activeSince === null || archivedAt !== null
			? []
			: [{ areaId, field: dateRule.field, group: dateRule.group, id, name }],
	);
}

/**
 * Whether two groups of date rules reach a member in common.
 *
 * @param group The one group, or null for every member.
 * @param other The other group, or null for every member.
 * @returns True when either is every member or both are the same group.
 */
function groupsOverlap(group: string | null, other: string | null): boolean {
	return group === null || other === null || group === other;
}

/**
 * The names of the other switched-on rules of the area that follow the same field with an
 * overlapping group.
 *
 * @param own The rule as stored or as the form holds it.
 * @param rules The switched-on rules; the occasion's own may be among them.
 * @returns The names, in the order of the rules.
 */
function overlappingNames(own: Readonly<RuleScope>, rules: readonly ActiveRule[]): string[] {
	return rules
		.filter(
			(rule) =>
				rule.id !== own.id &&
				rule.areaId === own.areaId &&
				rule.field === own.field &&
				groupsOverlap(own.group, rule.group),
		)
		.map(({ name }) => name);
}

export { activeRules, overlappingNames };
export type { ActiveRule, OverlapCandidate, RuleScope };
