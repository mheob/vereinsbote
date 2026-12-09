/**
 * How many of the user's free files of the occasion come from an earlier run (Design 8.1): those
 * the page loaded that are not among the files of the current run. A file of the run stays free
 * until the confirmation, so after `router.invalidate()` the loader names it too.
 *
 * @param ownFreeFileIds The ids of the user's own free files (`InvoiceFlowPage.ownFreeFileIds`).
 * @param runFileIds The ids of the files of the current run.
 * @returns The number of files of an earlier run.
 */
function earlierRunFileCount(
	ownFreeFileIds: readonly string[],
	runFileIds: readonly string[],
): number {
	const inRun = new Set(runFileIds);
	return ownFreeFileIds.filter((id) => !inRun.has(id)).length;
}

export { earlierRunFileCount };
