/*
 * What the privacy templates know about an instance: its platform, services, retention periods and
 * contact fields. The app builds it on the server; the website uses `GENERIC_PROFILE`.
 */

/** The languages of the templates. */
type PrivacyLocale = 'de' | 'en';

/** A text in both languages, written side by side. */
type Localized<T = string> = Readonly<Record<PrivacyLocale, T>>;

/**
 * The services and settings of an instance. Each field is `null` when unknown: the documents then
 * name every possibility, marked "falls genutzt" / "if used".
 */
interface PrivacyProfile {
	readonly platform: 'cloudflare' | 'node' | 'vercel' | null;
	readonly database: 'neon' | 'postgres' | null;
	/** Whether error monitoring with Sentry is set up (`SENTRY_DSN`), never the DSN. */
	readonly errorMonitoring: boolean | null;
	readonly storage: 'none' | 'r2' | 's3' | 'vercelBlob' | null;
	/** The mail providers of the instance's connections. */
	readonly mail: readonly ('graph' | 'resend')[] | null;
	/** Whether sign-in with Microsoft is set up (`MS_LOGIN_*`). */
	readonly microsoftLogin: boolean | null;
	/** Whether a heartbeat URL is set, never the URL. */
	readonly heartbeat: boolean | null;
	readonly retention: Readonly<{
		sendLogMonths: number;
		auditLogMonths: number;
		orphanMonths: number;
	}> | null;
	/** The labels of the data fields of each kind of contact, in the document's language. */
	readonly fields: Readonly<{ member: readonly string[]; partner: readonly string[] }> | null;
}

/** The profile of no instance in particular: everything unknown. The website shows it. */
const GENERIC_PROFILE: PrivacyProfile = {
	database: null,
	errorMonitoring: null,
	fields: null,
	heartbeat: null,
	mail: null,
	microsoftLogin: null,
	platform: null,
	retention: null,
	storage: null,
};

export { GENERIC_PROFILE };
export type { Localized, PrivacyLocale, PrivacyProfile };
