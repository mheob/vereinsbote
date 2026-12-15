/*
 * The rows of the table „Geschützte Felder“ as the settings page gets them. No server imports:
 * the browser uses this module too.
 */
import type { FieldKey } from './fields';
import { customFieldKey } from './fields';

/** A protected field of one kind with the areas that see it. */
type ProtectedFieldRow = Readonly<{
	key: FieldKey;
	/** The name of a custom field; null for a built-in field. */
	customName: string | null;
	areaIds: readonly string[];
}>;

/**
 * The rows of the table of one kind, from its field protection (`getFieldAreas`).
 *
 * @param fieldAreas The areas of each protected field, in the order of the table.
 * @param customFields The custom fields, for the names of protected custom fields.
 * @returns One row per field.
 */
function protectedFieldRows(
	fieldAreas: ReadonlyMap<FieldKey, readonly string[]>,
	customFields: readonly Readonly<{ id: string; name: string }>[],
): ProtectedFieldRow[] {
	const names = new Map(customFields.map((field) => [customFieldKey(field.id), field.name]));
	return [...fieldAreas].map(([key, areaIds]) => ({
		areaIds: [...areaIds],
		customName: names.get(key) ?? null,
		key,
	}));
}

export { protectedFieldRows };
export type { ProtectedFieldRow };
