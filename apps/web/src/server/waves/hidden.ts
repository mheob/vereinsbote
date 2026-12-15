import type { SQL } from 'drizzle-orm';
/*
 * The automatic waves an area may no longer see. The wave of an occasion with a date rule is made
 * for one day of the rule's field, so its day and its recipients tell that field's day and month
 * (Design 6.3, rulings R22, R25). An area that no longer sees the field therefore sees neither
 * such a wave nor its entries; a missing wave and a hidden one look alike. A manual wave and a
 * wave of an invoice occasion are never hidden. The occasion's current field decides, as in the
 * logbook (`addressCases`).
 */
import { isNull, notInArray, or } from 'drizzle-orm';

import { getFieldAreas } from '@/server/contacts/settings';
import type { DateField } from '@/server/date-rules/limits';
import { DATE_FIELDS } from '@/server/date-rules/limits';
import type { Db } from '@/server/db/client';
import { occasions, waves } from '@/server/db/schema';
import type { FieldAreas } from '@/server/occasions/occasions';

/**
 * The date fields an area does not see.
 *
 * @param fieldAreas Which areas see each protected member field.
 * @param areaId The area.
 * @returns The fields of the date rules the area does not see.
 */
function hiddenDateFieldsIn(fieldAreas: FieldAreas, areaId: string): DateField[] {
	return DATE_FIELDS.filter((field) => fieldAreas.get(field)?.includes(areaId) !== true);
}

/**
 * The date fields an area does not see. Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @returns The fields of the date rules the area does not see.
 */
async function hiddenDateFields(db: Db, areaId: string): Promise<DateField[]> {
	return hiddenDateFieldsIn(await getFieldAreas(db, 'member'), areaId);
}

/**
 * The condition that keeps out the automatic waves of a hidden field. Needs `waves` joined to its
 * `occasions`.
 *
 * @param hidden The date fields the wave's area does not see.
 * @returns The condition; undefined when the area sees every field.
 */
function waveIsShown(hidden: readonly DateField[]): SQL | undefined {
	if (hidden.length === 0) return undefined;
	return or(
		isNull(waves.occasionDay),
		isNull(occasions.dateField),
		notInArray(occasions.dateField, [...hidden]),
	);
}

/**
 * Whether a wave is one of a hidden field.
 *
 * @param wave Its day (set for an automatic wave) and the field of its occasion's rule.
 * @param wave.occasionDay The day of an automatic wave; null for another.
 * @param wave.dateField The field of the occasion's rule; null without one.
 * @param hidden The date fields the wave's area does not see.
 * @returns True when the area may not see it.
 */
function waveIsHidden(
	wave: Readonly<{ occasionDay: string | null; dateField: DateField | null }>,
	hidden: readonly DateField[],
): boolean {
	return wave.occasionDay !== null && wave.dateField !== null && hidden.includes(wave.dateField);
}

export { hiddenDateFields, hiddenDateFieldsIn, waveIsHidden, waveIsShown };
