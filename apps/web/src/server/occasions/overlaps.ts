/*
 * Overlapping occasions (Design 6.1): two occasions on the same date field are allowed, and a
 * member who fits both gets one mail per occasion. The occasion's page points this out when
 * another switched-on occasion of the same area follows the same field and their groups overlap:
 * either has no group, or both have the same. Pure.
 */
import type { OccasionRecord } from './occasions';

/** What an occasion needs to be compared. */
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
 * The names of the other switched-on occasions of the area whose date rule follows the same field
 * with an overlapping group.
 *
 * @param occasion The occasion of the page.
 * @param candidates The occasions to compare it with; the occasion itself may be among them.
 * @returns The names, in the order of the candidates; none for a manual occasion.
 */
function overlappingOccasions(
	occasion: Readonly<OverlapCandidate>,
	candidates: readonly Readonly<OverlapCandidate>[],
): string[] {
	const rule = occasion.dateRule;
	if (rule === null) return [];
	return candidates
		.filter(
			(other) =>
				other.id !== occasion.id &&
				other.areaId === occasion.areaId &&
				other.archivedAt === null &&
				other.activeSince !== null &&
				other.dateRule?.field === rule.field &&
				groupsOverlap(rule.group, other.dateRule.group),
		)
		.map(({ name }) => name);
}

export { overlappingOccasions };
export type { OverlapCandidate };
