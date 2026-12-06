/*
 * Forms the invoices of a run from the dropped files (Design 8.1): a PDF and an XML of the same
 * name without extension (whatever its case) make one invoice; every other file makes an invoice
 * of its own. Whether a PDF carries an embedded XML does not matter here.
 */

/** A file of the run, its type sniffed from its content. */
interface DroppedFile {
	readonly id: string;
	readonly name: string;
	readonly type: 'application/pdf' | 'application/xml';
}

/** The files of one invoice: at most one PDF and one XML, at least one of them. */
interface PairedFiles {
	readonly pdf: DroppedFile | null;
	readonly xml: DroppedFile | null;
}

/** What `lastIndexOf` returns when nothing matches. */
const NOT_FOUND = -1;

/**
 * The name a file pairs by: without its last extension, in one case and one Unicode form (a Mac
 * may write „ü“ as „u“ and a combining mark).
 *
 * @param name The file name.
 * @returns The key.
 */
function stemOf(name: string): string {
	const dot = name.lastIndexOf('.');
	return (dot === NOT_FOUND ? name : name.slice(0, dot)).normalize('NFC').toLowerCase();
}

/**
 * Pairs the files of a run.
 *
 * @param files The files in the order they were dropped.
 * @returns The invoices in the order of their first file; a file joins the first earlier invoice
 *   of its name that has only a file of the other type, so two PDFs of one name make two invoices.
 */
function pairFiles(files: readonly DroppedFile[]): PairedFiles[] {
	const pairs: { pdf: DroppedFile | null; stem: string; xml: DroppedFile | null }[] = [];
	for (const file of files) {
		const stem = stemOf(file.name);
		const slot = file.type === 'application/pdf' ? 'pdf' : 'xml';
		const open = pairs.find((pair) => pair.stem === stem && pair[slot] === null);
		if (open !== undefined) {
			open[slot] = file;
		} else if (slot === 'pdf') {
			pairs.push({ pdf: file, stem, xml: null });
		} else {
			pairs.push({ pdf: null, stem, xml: file });
		}
	}
	return pairs.map(({ pdf, xml }) => ({ pdf, xml }));
}

export { pairFiles };
export type { DroppedFile, PairedFiles };
