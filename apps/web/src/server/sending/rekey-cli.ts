import { runRekey } from './rekey-run';

/*
 * `vp run --filter web secrets:rekey`: seals the stored credentials of the connections under the
 * new `APP_SECRET` (see `rekey-run.ts` and the docs website, "Security").
 */

// oxlint-disable-next-line node/no-top-level-await -- tsx runs this file as an ES module script
process.exitCode = await runRekey(
	// oxlint-disable-next-line node/no-process-env -- standalone script, runs outside the app's env parsing
	process.env,
	{
		/* oxlint-disable no-console -- CLI output */
		error: (message) => {
			console.error(message);
		},
		log: (message) => {
			console.log(message);
		},
		/* oxlint-enable no-console */
	},
);
