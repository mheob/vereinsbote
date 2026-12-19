import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { useFormStatus } from 'react-dom';

import type { ButtonVariant } from '@/components/ui/button';
import { buttonClass } from '@/components/ui/button';

import { useHydrated } from './use-hydrated';

/**
 * The submit button of a form with a React form action. It shows the pending state of its own
 * form only, so two forms that share one action each show their own.
 *
 * Until the page is hydrated it is pending as well: React Aria then renders it with
 * `type="button"` and `aria-disabled="true"` and ignores presses. It stays focusable and is
 * announced as unavailable, so keyboard users find it where it will be, and a click before
 * hydration neither submits the form natively nor loses the input (see `PostForm`).
 *
 * @param props The button's props.
 * @param props.children The label.
 * @param props.describedBy The id of a text that describes the button, e.g. a warning to read
 *   before pressing it.
 * @param props.isPending The pending state of a form submitted through `onSubmit` instead of a
 *   form action, which `useFormStatus` does not see.
 * @param props.variant The kind of button, `primary` by default (`danger` for a deletion).
 * @returns The button.
 */
export function SubmitButton({
	children,
	describedBy,
	isPending,
	variant = 'primary',
}: Readonly<{
	children: ReactNode;
	describedBy?: string;
	isPending?: boolean;
	variant?: ButtonVariant;
}>): ReactNode {
	const { pending } = useFormStatus();
	const hydrated = useHydrated();
	return (
		<Button
			aria-describedby={describedBy}
			className={buttonClass(variant)}
			isPending={!hydrated || (isPending ?? pending)}
			type="submit"
		>
			{children}
		</Button>
	);
}
