import type { BetterAuthOptions, SocialProviders } from 'better-auth';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { isAPIError } from 'better-auth/api';
import { magicLink } from 'better-auth/plugins/magic-link';
import { tanstackStartCookies } from 'better-auth/tanstack-start';

import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import { LOGIN_CONFIRM_PATH } from '@/paths';
import {
	deriveAuthSecret,
	deriveLoginWindowKey,
	hashLoginWindowEmail,
} from '@/server/crypto/secrets';
import type { Db } from '@/server/db/client';
import { account, rateLimit, session, user, verification } from '@/server/db/schema';
import type { Env } from '@/server/env';
import { errorLabel, errorLabelWithCause } from '@/server/error-label';
import type { SystemMail, SystemMailDelivery, SystemMailer } from '@/server/mail/system-mailer';
import { logCondition, reportError } from '@/server/monitoring/report';
import { closeSetupRecoveryFor } from '@/server/setup/setup';
import { findUserByEmail, findUserById, recordSignIn } from '@/server/users/repo';

import { normalizeEmail } from './email';
import { allowLoginLink } from './login-link-days';
import { isServerOpenedSession, sessionForUser } from './session-for-user';
// oxlint-disable-next-line import/max-dependencies -- the door for errors is one more import the auth module needs, not a reason to split it
import { LINK_REQUEST_WINDOW_SECONDS, LINK_REQUESTS_PER_WINDOW } from './sign-in-limits';

/** 15 minutes. */
const LOGIN_LINK_TTL_SECONDS = 900;
/** 7 days. */
const SESSION_TTL_SECONDS = 604_800;
/** 1 day: a session used after this age gets a fresh `SESSION_TTL_SECONDS` (sliding expiry). */
const SESSION_REFRESH_AGE_SECONDS = 86_400;
const HTTP_INTERNAL_SERVER_ERROR = 500;

/**
 * Where the rate limiter reads the client address, per platform (build constant). Cloudflare
 * sets `cf-connecting-ip`, Vercel sets `x-forwarded-for` to the client address. Node (Docker)
 * must run behind a reverse proxy that sets `x-forwarded-for` to the single client address;
 * otherwise all clients share one bucket.
 */
const IP_ADDRESS_HEADERS =
	import.meta.env.VITE_VB_PLATFORM === 'cloudflare' ? ['cf-connecting-ip'] : ['x-forwarded-for'];

/**
 * Every routed Better Auth endpoint except the ones the app uses: `/sign-in/magic-link`,
 * `/sign-in/social`, `/callback/:id` (Microsoft), `/sign-out`, `/ok` and `/error`. `/get-session`
 * is off as well: the app reads sessions on the server (`auth.api.getSession`), so the browser
 * needs no endpoint that returns the session and user. So is `/magic-link/verify`: a GET there
 * would use up the link, also when a mail scanner opens it. The login link leads to the app's
 * confirmation page instead, whose POST verifies it on the server (`verifyLoginLink` calls the
 * endpoint as `auth.api.magicLinkVerify`, which `disabledPaths` does not touch). A test keeps
 * this list complete for new Better Auth versions.
 */
const DISABLED_PATHS = [
	'/account-info',
	'/change-email',
	'/change-password',
	'/delete-user',
	'/delete-user/callback',
	'/get-access-token',
	'/get-session',
	'/link-social',
	'/list-accounts',
	'/list-sessions',
	'/magic-link/verify',
	'/refresh-token',
	'/request-password-reset',
	'/reset-password',
	'/revoke-other-sessions',
	'/revoke-session',
	'/revoke-sessions',
	'/send-verification-email',
	'/sign-in/email',
	'/sign-up/email',
	'/unlink-account',
	'/update-session',
	'/update-user',
	'/verify-email',
	'/verify-password',
];

/**
 * What the app stores of the tokens Microsoft issues at sign-in: nothing. Better Auth would keep
 * the access, refresh and ID token with their expiry in the `account` row in plain text, but the
 * app never reads them (`DISABLED_PATHS` closes every endpoint that could) and the Microsoft
 * profile is fetched before the row is written. `auth.test.ts` (`provider tokens`) holds both hooks
 * that apply this.
 */
const NO_PROVIDER_TOKENS = {
	accessToken: null,
	accessTokenExpiresAt: null,
	idToken: null,
	refreshToken: null,
	refreshTokenExpiresAt: null,
};

/**
 * The hook of a write to `account`: replaces the token fields and leaves the account id, the
 * provider and the user (the link itself) and the scope as they are.
 *
 * @returns The data Better Auth merges into the row.
 */
// oxlint-disable-next-line typescript/promise-function-async -- the hook type returns a promise, dropping fields needs no I/O, and an async function without await trips Sonar (S7503)
function dropProviderTokens(): Promise<{ data: typeof NO_PROVIDER_TOKENS }> {
	return Promise.resolve({ data: NO_PROVIDER_TOKENS });
}

/** The message of `createSessionFor` when the user gets no session. */
const SESSION_NOT_CREATED = 'No session was opened for the user.';

/** Keeps a promise running after the response, like `waitUntil`. */
type BackgroundRunner = (promise: Promise<unknown>) => void;

interface AuthDeps {
	db: Db;
	env: Env;
	mailer: SystemMailer;
	/** Keeps the delivery of login links running after the request. Defaults to `runDetached`. */
	runInBackground?: BackgroundRunner;
}

/** The login link is unknown, expired, already used, or its user may not sign in. */
class LoginLinkInvalidError extends Error {
	public constructor() {
		super('The login link is invalid, expired or already used.');
		this.name = 'LoginLinkInvalidError';
	}
}

/**
 * Logs that a login link could not be sent. Code or name only: the message of a transport error
 * may carry connection details, and the mail itself carries the link.
 *
 * @param error The error of the mailer.
 */
function logSendFailure(error: unknown): void {
	reportError('login link not sent', error, errorLabel(error));
}

type AuthLogLevel = Parameters<NonNullable<NonNullable<BetterAuthOptions['logger']>['log']>>[0];

/**
 * Better Auth's log output, at its own level (`warn` and above). Its messages may carry request
 * values (origins, redirect URLs), and its arguments are often database errors whose message
 * lists the query and its parameters (session tokens, user ids, addresses). So neither goes out:
 * only the level and the code or name of each argument (`errorLabelWithCause`).
 *
 * @param level The level of the entry.
 * @param _message Better Auth's message, never logged.
 * @param args The values Better Auth logs with it, logged by code or name only.
 */
function logAuthEvent(level: AuthLogLevel, _message: string, ...args: readonly unknown[]): void {
	const labels = args.map((arg) => errorLabelWithCause(arg));
	if (level === 'error') {
		// An error among the arguments is a failure to report; without one it is a condition.
		const thrown = args.find((arg) => arg instanceof Error);
		if (thrown === undefined) logCondition('better auth', level, ...labels);
		else reportError('better auth', thrown, level, ...labels);
		return;
	}
	/* oxlint-disable no-console -- Better Auth's events, reduced to their codes */
	if (level === 'warn') console.warn('better auth', level, ...labels);
	else console.info('better auth', level, ...labels);
	/* oxlint-enable no-console */
}

/**
 * Default background runner: lets the promise finish on its own, which a Node process allows.
 *
 * @param promise The work to finish after the response.
 */
function runDetached(promise: Promise<unknown>): void {
	// oxlint-disable-next-line promise/prefer-await-to-then -- nothing awaits a detached promise
	promise.catch(logSendFailure);
}

/**
 * The login link mail in the recipient's language; the link is the button.
 *
 * @param mail The mail.
 * @param mail.to The normalized address.
 * @param mail.link The login link.
 * @param mail.locale The recipient's stored language (`user.locale`).
 * @returns The mail.
 */
function loginLinkMail({
	to,
	link,
	locale,
}: Readonly<{ to: string; link: string; locale: Locale }>): SystemMail {
	return {
		content: {
			button: { label: translate(locale, 'mail.system.login.button'), url: link },
			heading: translate(locale, 'mail.system.login.heading'),
			paragraphs: [
				translate(locale, 'mail.system.greetingWithoutName'),
				translate(locale, 'mail.system.login.text'),
				translate(locale, 'mail.system.login.validity'),
				translate(locale, 'mail.system.login.ignore'),
			],
		},
		locale,
		subject: translate(locale, 'mail.system.login.subject'),
		to,
	};
}

/**
 * Does the database work of a login link, or the same work without a mail. Never rejects: a
 * failure is logged by code when a mail was meant, and nothing is delivered.
 *
 * @param mailer The mailer.
 * @param mail The login link mail, or null when none goes out.
 * @returns The delivery, or null.
 */
async function prepareLoginLink(
	mailer: Readonly<SystemMailer>,
	mail: Readonly<SystemMail> | null,
): Promise<SystemMailDelivery | null> {
	try {
		return await mailer.prepare(mail);
	} catch (error) {
		if (mail !== null) logSendFailure(error);
		return null;
	}
}

/** Resolves on the next macrotask, after the current one and all its microtasks have run. */
async function nextMacrotask(): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<null>();
	setTimeout(() => {
		resolve(null);
	}, 0);
	await promise;
}

/**
 * Delivers a prepared login link, starting on the next macrotask: by then the `sendMagicLink`
 * callback has returned and Better Auth has built its response, so not even the synchronous start
 * of rendering the mail delays the answer. Never rejects: a failure is logged, since nobody waits
 * for it.
 *
 * @param delivery The delivery of the prepared mail.
 */
async function deliverLoginLink(delivery: SystemMailDelivery): Promise<void> {
	await nextMacrotask();
	try {
		await delivery();
	} catch (error) {
		logSendFailure(error);
	}
}

/**
 * The link of a login link mail: the app's confirmation page, whose button signs in. Only its
 * POST uses up the token, so a mail scanner that opens the link leaves it valid.
 *
 * @param appUrl `APP_URL`.
 * @param token The token of the link.
 * @returns The link.
 */
function confirmationLink(appUrl: URL, token: string): string {
	const link = new URL(LOGIN_CONFIRM_PATH, appUrl.origin);
	link.searchParams.set('token', token);
	return link.href;
}

/**
 * Builds the `sendMagicLink` callback. It sends only when the request opened the login link
 * window of the address, a link of the club day is left (`LOGIN_LINKS_PER_DAY`) and the user
 * exists and is not disabled, in the user's stored language. Every request runs the same
 * statements in the same order, whether the address is invited or not: the window upsert and the
 * day's count, the user lookup and the mailer's preparation (the system sender, its credentials,
 * the brand and the count, which adds nothing without a mail). The mail is rendered and sent from
 * the next macrotask on, once the callback has returned (`deliverLoginLink`). So neither the
 * result nor the response time tells which addresses are invited. The preparation needs the
 * database, which on Cloudflare ends with the response, so it runs first; the delivery needs none.
 *
 * @param deps The dependencies of the auth instance.
 * @param deps.db The database.
 * @param deps.env The environment (`APP_URL`).
 * @param deps.mailer The mailer for login links.
 * @param deps.runInBackground Keeps the delivery running after the request.
 * @param windowKey The HMAC key for the login link windows.
 * @returns The callback for the magic link plugin.
 */
function createLinkSender(
	{ db, env, mailer, runInBackground = runDetached }: AuthDeps,
	windowKey: CryptoKey,
): (data: Readonly<{ email: string; token: string }>) => Promise<void> {
	return async ({ email, token }) => {
		const to = normalizeEmail(email);
		const emailHash = await hashLoginWindowEmail(windowKey, to);
		const [allowed, found] = await Promise.all([
			allowLoginLink(db, emailHash, new Date()),
			findUserByEmail(db, to),
		]);
		const mail =
			allowed && found !== null && found.status !== 'disabled'
				? loginLinkMail({ link: confirmationLink(env.appUrl, token), locale: found.locale, to })
				: null;
		const delivery = await prepareLoginLink(mailer, mail);
		if (delivery !== null) runInBackground(deliverLoginLink(delivery));
	};
}

/**
 * The Microsoft provider, when configured: limited to the club's tenant and without sign-up. An
 * invited user is linked by the verified e-mail address the tenant reports.
 *
 * @param microsoftLogin The Microsoft settings, or null when Microsoft login is off.
 * @returns The social providers for Better Auth.
 */
function socialProviders(microsoftLogin: Readonly<Env['microsoftLogin']>): SocialProviders {
	if (microsoftLogin === null) return {};
	return {
		microsoft: {
			clientId: microsoftLogin.clientId,
			clientSecret: microsoftLogin.clientSecret,
			disableImplicitSignUp: true,
			// The app shows no avatars, so skip the Graph request for the photo.
			disableProfilePhoto: true,
			disableSignUp: true,
			tenantId: microsoftLogin.tenantId,
		},
	};
}

// The instance type is inferred from these options; `Auth` is derived from this function.
// oxlint-disable-next-line typescript/explicit-function-return-type -- see above; Drizzle clients are mutable
function buildAuth(deps: AuthDeps, secret: string, windowKey: CryptoKey) {
	const { db, env } = deps;
	return betterAuth({
		account: {
			accountLinking: {
				enabled: true,
				// Users exist only by invitation of an admin, so the stored address is trusted even
				// before its first sign-in; the provider must still report the address as verified.
				requireLocalEmailVerified: false,
			},
		},
		advanced: { ipAddress: { ipAddressHeaders: IP_ADDRESS_HEADERS } },
		baseURL: env.appUrl.origin,
		database: drizzleAdapter(db, {
			provider: 'pg',
			schema: { account, rateLimit, session, user, verification },
		}),
		databaseHooks: {
			// The link to the Microsoft account stays, the tokens never reach the database.
			account: { create: { before: dropProviderTokens }, update: { before: dropProviderTokens } },
			session: {
				create: {
					// The first session of a user activates an invited one and is kept as the first
					// sign-in. A sign-in of the setup admin closes the setup's recovery; the setup's own
					// session does not, its route does so once the cookie is on the response.
					async after(created, context) {
						await recordSignIn(db, created.userId);
						if (!isServerOpenedSession(context)) {
							await closeSetupRecoveryFor(db, created.userId);
						}
					},
					// Disabled users get no session, whatever the way they sign in.
					async before(data) {
						const found = await findUserById(db, data.userId);
						return found !== null && found.status !== 'disabled';
					},
				},
			},
			// No sign-up anywhere: users are created by the app (setup, invitation), never by Better Auth.
			// oxlint-disable-next-line typescript/require-await -- the hook type is async, refusing needs no I/O
			user: { create: { before: async () => false } },
		},
		disabledPaths: DISABLED_PATHS,
		emailAndPassword: { enabled: false },
		logger: { level: 'warn', log: logAuthEvent },
		// Unexpected errors leave the HTTP handler instead of being printed whole by Better Auth's
		// router; `handleAuthRequest` logs them by code. API errors (4xx) stay responses.
		onAPIError: { throw: true },
		plugins: [
			magicLink({
				disableSignUp: true,
				expiresIn: LOGIN_LINK_TTL_SECONDS,
				sendMagicLink: createLinkSender(deps, windowKey),
				storeToken: 'hashed',
			}),
			sessionForUser,
			// Must stay last: forwards cookies of server-side calls (session refresh) to the response.
			tanstackStartCookies(),
		],
		// In every environment, stored in the database so all isolates share the counters.
		rateLimit: {
			customRules: {
				'/sign-in/magic-link': {
					max: LINK_REQUESTS_PER_WINDOW,
					window: LINK_REQUEST_WINDOW_SECONDS,
				},
			},
			enabled: true,
			storage: 'database',
		},
		secret,
		session: { expiresIn: SESSION_TTL_SECONDS, updateAge: SESSION_REFRESH_AGE_SECONDS },
		socialProviders: socialProviders(env.microsoftLogin),
		telemetry: { enabled: false },
		user: {
			additionalFields: {
				isAdmin: { defaultValue: false, input: false, required: true, type: 'boolean' },
				status: { defaultValue: 'invited', input: false, required: true, type: 'string' },
			},
		},
	});
}

type Auth = ReturnType<typeof buildAuth>;

/**
 * Creates the Better Auth instance: login links by mail, optionally Microsoft, no passwords and
 * no sign-up.
 *
 * @param deps The database, the environment, the mailer for login links and the runner that
 *   sends them after the response.
 * @returns The auth instance.
 */
async function createAuth(deps: AuthDeps): Promise<Auth> {
	const [secret, windowKey] = await Promise.all([
		deriveAuthSecret(deps.env.appSecret),
		deriveLoginWindowKey(deps.env.appSecret),
	]);
	return buildAuth(deps, secret, windowKey);
}

/**
 * Hands an HTTP request under `/api/auth/` to Better Auth. An unexpected failure is logged by
 * code only and answered with a bare 500: the error of a failed query lists the query and its
 * parameters (session tokens, addresses), which Better Auth's router would print whole. A 5xx
 * response of Better Auth itself is logged by its status only, never its body.
 *
 * @param auth The auth instance (its HTTP handler).
 * @param request The request.
 * @returns Better Auth's response, or 500.
 */
async function handleAuthRequest(auth: Pick<Auth, 'handler'>, request: Request): Promise<Response> {
	try {
		const response = await auth.handler(request);
		if (response.status >= HTTP_INTERNAL_SERVER_ERROR) {
			logCondition('better auth HTTP', String(response.status));
		}
		return response;
	} catch (error) {
		reportError('auth request failed', error, errorLabelWithCause(error));
		return new Response(null, { status: HTTP_INTERNAL_SERVER_ERROR });
	}
}

/**
 * Requests a login link. Resolves the same way for invited, unknown and disabled addresses.
 *
 * @param auth The auth instance.
 * @param email The address as typed.
 */
async function requestLoginLink(auth: Auth, email: string): Promise<void> {
	await auth.api.signInMagicLink({
		body: { email: normalizeEmail(email) },
		headers: new Headers(),
	});
}

/**
 * Checks a login link and opens a session; the token is used up. The confirmation page calls it
 * when its button is pressed (`/login/confirm`).
 *
 * @param auth The auth instance.
 * @param token The token of the link.
 * @returns The user id and the `Set-Cookie` header of the new session.
 * @throws {LoginLinkInvalidError} When the link is unknown, expired, used or its user is disabled.
 */
async function verifyLoginLink(
	auth: Auth,
	token: string,
): Promise<{ userId: string; setCookie: string }> {
	try {
		const { headers, response } = await auth.api.magicLinkVerify({
			headers: new Headers(),
			query: { token },
			returnHeaders: true,
		});
		const setCookie = headers.get('set-cookie');
		if (setCookie === null) throw new LoginLinkInvalidError();
		return { setCookie, userId: response.user.id };
	} catch (error) {
		// Without a callback URL every rejection of the link is an APIError (a redirect with
		// `?error=`); anything else is a real failure and is rethrown.
		if (isAPIError(error)) throw new LoginLinkInvalidError();
		throw error;
	}
}

/**
 * Opens a session for a user without a login link, for a user the app has identified itself (the
 * first admin, right after the setup). Inside a TanStack Start request the `tanstackStartCookies`
 * plugin also puts the cookie on the response. On Cloudflare, pass the request's auth instance.
 *
 * @param auth The auth instance.
 * @param userId The id of the user.
 * @returns The `Set-Cookie` header of the new session.
 * @throws {Error} `SESSION_NOT_CREATED` when the user is unknown or disabled.
 */
async function createSessionFor(auth: Auth, userId: string): Promise<{ setCookie: string }> {
	let setCookie: string | null = null;
	try {
		const { headers } = await auth.api.createSessionForUser({
			body: { userId },
			returnHeaders: true,
		});
		setCookie = headers.get('set-cookie');
	} catch (error) {
		if (!isAPIError(error)) throw error;
	}
	if (setCookie === null) throw new Error(SESSION_NOT_CREATED);
	return { setCookie };
}

export {
	LOGIN_LINK_TTL_SECONDS,
	LoginLinkInvalidError,
	SESSION_NOT_CREATED,
	SESSION_REFRESH_AGE_SECONDS,
	SESSION_TTL_SECONDS,
	createAuth,
	createSessionFor,
	handleAuthRequest,
	requestLoginLink,
	verifyLoginLink,
};
export type { Auth, BackgroundRunner };
