import { errorLabelWithCause } from '@/server/error-label';

/** The part of `console` the guard needs. */
interface ErrorSink {
	readonly error: (...data: readonly unknown[]) => void;
}

/** What goes out when a call leaves nothing to print. */
const OMITTED = 'console.error output omitted';

/** Marks the guard's function, so that a second install finds it and does nothing. */
const MARK = Symbol.for('vereinsbote.console-guard');

// The label of an error, never its message; `unknown` when even reading it throws.
function labelOf(error: unknown): string {
	try {
		return errorLabelWithCause(error);
	} catch {
		return 'unknown';
	}
}

/**
 * What a call may print: texts and numbers (the door's own lines consist of nothing else) stay,
 * an error becomes its label in the same place, everything else (objects, `null`, functions, the
 * info React passes) is left out.
 *
 * @param data The arguments of the call.
 * @returns The arguments to print.
 */
function safeData(data: readonly unknown[]): unknown[] {
	const kept = data.flatMap((value): unknown[] => {
		if (typeof value === 'string' || typeof value === 'number') return [value];
		return value instanceof Error ? [labelOf(value)] : [];
	});
	return data.length > 0 && kept.length === 0 ? [OMITTED] : kept;
}

/**
 * Keeps the message and the stack of an error out of the log when a framework or a library
 * reports it itself (TanStack logs a failed render on its own, outside the door in `report.ts`):
 * from now on `target.error` prints each error as its label (`errorLabelWithCause`) and drops the
 * arguments that are neither a text nor a number. A line of the door passes unchanged. It changes
 * only what is printed, never throws and does nothing when the guard is installed already (the
 * mark sits on the function, so every copy of this module sees it) or when `target.error` cannot
 * be replaced.
 *
 * @param target Where to install it; `console` in the app, a stand-in in tests.
 */
function guardConsoleError(target: ErrorSink = console): void {
	const earlier = target.error;
	if (Reflect.get(earlier, MARK) === true) return;
	const guard = (...data: readonly unknown[]): void => {
		Reflect.apply(earlier, target, safeData(data));
	};
	Reflect.set(guard, MARK, true);
	Reflect.set(target, 'error', guard);
}

export { guardConsoleError };
export type { ErrorSink };
