/**
 * Orders strings by code points, independent of the locale.
 * @param a One string.
 * @param b The other string.
 * @returns A negative number, zero or a positive number, as `Array#toSorted` expects.
 */
export function compareCodePoints(a: string, b: string): number {
	return Number(a > b) - Number(a < b);
}
