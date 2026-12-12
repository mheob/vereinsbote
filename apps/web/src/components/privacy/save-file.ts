/**
 * How long the object URL of a saved file stays valid: the browser starts the download after the
 * click, not during it, and some browsers lose a URL revoked at once.
 */
const REVOKE_DELAY_MS = 60_000;

/**
 * Saves an HTML document as a file through the browser's download: a Blob, an object URL and a
 * link with `download`, which is clicked and removed. There is no download URL on the server; the
 * file comes from the result of a server function. Browser only.
 *
 * @param fileName The name of the file.
 * @param html The document.
 */
export function saveHtmlFile(fileName: string, html: string): void {
	const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = fileName;
	link.hidden = true;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => {
		URL.revokeObjectURL(url);
	}, REVOKE_DELAY_MS);
}
