/**
 * The word a screen reader says before a gap, like `privacy.gap` in the app's dictionaries.
 * @param lang The language of the page (`de` or `en`).
 * @returns `Lücke:` in German, `Gap:` otherwise.
 */
export function gapLabel(lang: string): string {
	return lang === 'de' ? 'Lücke:' : 'Gap:';
}
