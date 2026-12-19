import { createServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useActionState } from 'react';
import { Button, Form } from 'react-aria-components';
import { useFormStatus } from 'react-dom';
import { z } from 'zod';

import type { Locale } from '@/i18n/locale';
import { LOCALE_COOKIE, SUPPORTED_LOCALES } from '@/i18n/locale';
import { useLocale, useT } from '@/i18n/use-t';

import { changeLocale } from './change-locale';

/** One year. */
const LOCALE_COOKIE_MAX_AGE_SECONDS = 31_536_000;

const buttonClass =
	'rounded-full px-2.5 py-1 text-xs font-semibold text-fg-muted data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-hovered:text-fg data-pending:opacity-70 aria-[current=true]:bg-surface aria-[current=true]:text-fg aria-[current=true]:shadow-sm aria-[current=true]:ring-1 aria-[current=true]:ring-line-strong';

/**
 * Keeps the chosen language in the `locale` cookie and, for a signed-in user, in `user.locale`
 * (the language of the user's system mails). Server modules are imported inside the handler, so
 * they stay out of the client bundle.
 */
const saveLocale = createServerFn({ method: 'POST' })
	.validator(z.enum(SUPPORTED_LOCALES))
	.handler(async ({ data: locale }) => {
		const [{ getRequest, setCookie }, { getAppContext }, { getSessionUser }, { setUserLocale }] =
			await Promise.all([
				import('@tanstack/react-start/server'),
				import('@/platform/context'),
				import('@/server/auth/session'),
				import('@/server/users/repo'),
			]);
		const { auth, db, env } = await getAppContext();
		setCookie(LOCALE_COOKIE, locale, {
			maxAge: LOCALE_COOKIE_MAX_AGE_SECONDS,
			path: '/',
			sameSite: 'lax',
			secure: env.appUrl.protocol === 'https:',
		});
		const user = await getSessionUser(auth, db, getRequest().headers);
		if (user !== null) await setUserLocale(db, user.id, locale);
	});

/**
 * Form action: saves the language of the pressed button, then reloads the page in it.
 *
 * @param failures How many saves have failed so far.
 * @param formData The submitted form with the pressed button's `locale`.
 * @returns The failures, one more when this save failed.
 */
async function chooseLocale(failures: number, formData: FormData): Promise<number> {
	const result = await changeLocale(formData, {
		reload() {
			globalThis.location.reload();
		},
		save: async (locale) => saveLocale({ data: locale }),
	});
	return result === 'failed' ? failures + 1 : failures;
}

function LocaleButton({
	locale,
	isCurrent,
}: Readonly<{ locale: Locale; isCurrent: boolean }>): ReactNode {
	const t = useT();
	const { pending } = useFormStatus();
	return (
		<Button
			aria-current={isCurrent ? 'true' : undefined}
			className={buttonClass}
			isPending={pending}
			lang={locale}
			name="locale"
			type="submit"
			value={locale}
		>
			{t(`language.${locale}`)}
		</Button>
	);
}

/**
 * Two buttons, „Deutsch“ and „English“, each named in its own language, as a compact pill. The
 * current one is marked with `aria-current`. A failed save is announced next to them.
 *
 * @returns The language switcher.
 */
export function LanguageSwitcher(): ReactNode {
	const t = useT();
	const current = useLocale();
	const [failures, action] = useActionState(chooseLocale, 0);
	return (
		<Form action={action} className="flex flex-wrap items-center gap-2">
			<fieldset className="flex gap-0.5 rounded-full border border-line bg-surface-muted p-0.5">
				<legend className="sr-only">{t('language.label')}</legend>
				{SUPPORTED_LOCALES.map((locale) => (
					<LocaleButton isCurrent={locale === current} key={locale} locale={locale} />
				))}
			</fieldset>
			{failures === 0 ? null : (
				// A new element per failure, so a repeated failure is announced again.
				<p className="text-sm text-danger" key={failures} role="alert">
					{t('language.saveFailed')}
				</p>
			)}
		</Form>
	);
}
