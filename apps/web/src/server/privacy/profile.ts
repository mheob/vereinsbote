import type { PrivacyProfile } from '@vereinsbote/privacy';

import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import type { PlatformName } from '@/platform/platform';
import type { ContactKind } from '@/server/contacts/fields';
import { CONTACT_FIELDS } from '@/server/contacts/fields';
import { listCustomFields } from '@/server/contacts/settings';
import type { Db } from '@/server/db/client';
import { mailConnections } from '@/server/db/schema';
import type { Env } from '@/server/env';

import { getRetentionMonths } from './settings';

/*
 * The profile of this instance for the privacy templates (design 10.3): which services it uses,
 * its retention periods and the fields of its contacts. Only facts go in, never a value of the
 * configuration: no URL, host, key or secret.
 */

/** Neon's database hosts: `<endpoint>.<region>.aws.neon.tech` and the like. */
const NEON_HOST_SUFFIX = '.neon.tech';

/**
 * Tells whether a database address points at Neon. Only the host is read; the address goes
 * nowhere, also not into an error.
 *
 * @param databaseUrl The `DATABASE_URL`.
 * @returns True for a host under `neon.tech`.
 */
function isNeonDatabase(databaseUrl: string): boolean {
	const host = URL.parse(databaseUrl)?.hostname.toLowerCase();
	return host?.endsWith(NEON_HOST_SUFFIX) === true;
}

/**
 * The database of the instance: Vercel and Cloudflare speak to Neon only (the `neon` driver),
 * Node/Docker to any PostgreSQL, Neon among them.
 *
 * @param env The environment.
 * @param platform The platform of the build.
 * @returns The database.
 */
function databaseOf(env: Env, platform: PlatformName): 'neon' | 'postgres' {
	if (platform !== 'node') return 'neon';
	return isNeonDatabase(env.databaseUrl) ? 'neon' : 'postgres';
}

/**
 * The file storage of the instance, as `openStorage` picks it: R2 on Cloudflare (the binding
 * `MEDIA_BUCKET` is part of `wrangler.jsonc`), Vercel Blob with its token, S3 with its settings
 * under Node.
 *
 * @param env The environment.
 * @param platform The platform of the build.
 * @returns The storage, `none` when the instance has none.
 */
function storageOf(env: Env, platform: PlatformName): NonNullable<PrivacyProfile['storage']> {
	if (platform === 'cloudflare') return 'r2';
	if (platform === 'vercel') return env.blobToken === null ? 'none' : 'vercelBlob';
	return env.s3 === null ? 'none' : 's3';
}

/**
 * The labels of a kind's fields: the built-in ones in the language, then the custom fields by
 * their names, oldest first.
 *
 * @param db The database.
 * @param kind The kind of contact.
 * @param locale The language of the documents.
 * @returns The labels.
 */
async function fieldLabels(db: Db, kind: ContactKind, locale: Locale): Promise<string[]> {
	const custom = await listCustomFields(db, kind);
	return [
		...CONTACT_FIELDS[kind].map((field) => translate(locale, `import.field.${field}`)),
		...custom.map(({ name }) => name),
	];
}

/**
 * The kinds of the mail connections, each once and sorted.
 *
 * @param db The database.
 * @returns The kinds.
 */
async function mailKinds(db: Db): Promise<NonNullable<PrivacyProfile['mail']>> {
	const rows = await db
		.selectDistinct({ kind: mailConnections.kind })
		.from(mailConnections)
		.orderBy(mailConnections.kind);
	return rows.map(({ kind }) => kind);
}

/**
 * Builds the profile of this instance for the privacy templates: the platform from the build, the
 * database (Neon on Vercel and Cloudflare, under Node told by the host of its address), the file
 * storage from the configuration, the mail providers of the connections, whether Microsoft
 * sign-in, a heartbeat and error monitoring are set up, the retention periods and the contact fields.
 *
 * @param db The database.
 * @param env The environment; only whether a setting exists goes into the profile.
 * @param platform The platform of the build.
 * @param locale The language of the documents, for the labels of the built-in fields.
 * @returns The profile, free of URLs, addresses and secrets.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function instanceProfile(
	db: Db,
	env: Env,
	platform: PlatformName,
	locale: Locale,
): Promise<PrivacyProfile> {
	const [mail, retention, member, partner] = await Promise.all([
		mailKinds(db),
		getRetentionMonths(db),
		fieldLabels(db, 'member', locale),
		fieldLabels(db, 'partner', locale),
	]);
	return {
		database: databaseOf(env, platform),
		errorMonitoring: env.sentry !== null,
		fields: { member, partner },
		heartbeat: env.heartbeatUrl !== null,
		mail,
		microsoftLogin: env.microsoftLogin !== null,
		platform,
		retention,
		storage: storageOf(env, platform),
	};
}

export { instanceProfile };
