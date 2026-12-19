/**
 * The initials of a name for the avatar: the first letters of the first and the last word.
 *
 * @param name The user's name.
 * @returns One or two capital letters; empty for an empty name.
 */
function initials(name: string): string {
	const words = name
		.trim()
		.split(/\s+/u)
		.filter((word) => word !== '');
	const [first = '', ...rest] = words;
	const last = rest.pop() ?? '';
	return `${first.charAt(0)}${last.charAt(0)}`.toLocaleUpperCase();
}

export { initials };
