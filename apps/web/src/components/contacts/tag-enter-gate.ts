/** What the tag field reports of one press of Enter: the key handler and the picked suggestion. */
interface EnterGate {
	/** The key handler saw Enter with this typed text. */
	readonly enter: (typed: string) => void;
	/** The combo box picked this suggestion (Enter on a focused one, or a click). */
	readonly pick: (text: string) => void;
}

/**
 * Decides what one press of Enter adds in the tag field: the chosen suggestion, or the typed text
 * when none was chosen. React Aria's combo box picks a focused suggestion on Enter, and the key
 * handler of the field sees the same press; which of the two runs first is up to the library, so
 * the decision does not wait on that order. A pick adds its suggestion at once. The typed text
 * is added after the event, and only when no pick came in it.
 *
 * @param add Adds a tag by its text.
 * @returns The gate: call `enter` from the key handler and `pick` from the combo box's change.
 */
function createEnterGate(add: (text: string) => void): EnterGate {
	let typed: string | null = null;
	let picked = false;
	let scheduled = false;
	const settle = (): void => {
		const text = typed;
		const wasPicked = picked;
		scheduled = false;
		typed = null;
		picked = false;
		if (text !== null && !wasPicked) add(text);
	};
	const schedule = (): void => {
		if (scheduled) return;
		scheduled = true;
		queueMicrotask(settle);
	};
	return {
		enter: (text) => {
			typed = text;
			schedule();
		},
		pick: (text) => {
			picked = true;
			add(text);
			schedule();
		},
	};
}

export { createEnterGate };
export type { EnterGate };
