/**
 * The choices of the opt-out box that fit the typed text.
 *
 * @param choices The choices.
 * @param input The typed text; empty keeps every choice.
 * @param labelOf The text a choice shows.
 * @param contains Whether a text contains a part (React Aria's `contains` of a filter).
 * @returns The choices whose label contains the input, in their order.
 */
// oxlint-disable-next-line eslint/max-params -- the filter and the label come from the caller
export function matchingChoices<T>(
	choices: readonly T[],
	input: string,
	labelOf: (choice: T) => string,
	contains: (text: string, part: string) => boolean,
): T[] {
	return choices.filter((choice) => contains(labelOf(choice), input));
}
