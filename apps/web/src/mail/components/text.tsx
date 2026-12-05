import type { CSSProperties, ReactNode } from 'react';

interface TextProps {
	readonly children: ReactNode;
	readonly color: string;
	readonly fontFamily: string;
	/** Space below the paragraph, in pixels. */
	readonly spaceAfter: number;
}

interface ParagraphProps extends TextProps {
	/** Space above the paragraph, in pixels; none unless given. */
	readonly spaceBefore?: number;
}

/**
 * A CSS length in pixels.
 *
 * @param space The length, in pixels.
 * @returns E.g. `16px`, or `0` without a unit.
 */
function pixels(space: number): string {
	return space === 0 ? '0' : `${String(space)}px`;
}

/**
 * The margin of a block of body text.
 *
 * @param spaceBefore The space above, in pixels.
 * @param spaceAfter The space below, in pixels.
 * @returns The CSS margin.
 */
function margin(spaceBefore: number, spaceAfter: number): number | string {
	if (spaceBefore === 0 && spaceAfter === 0) return 0;
	return `${pixels(spaceBefore)} 0 ${pixels(spaceAfter)}`;
}

/**
 * The style of body text.
 *
 * @param color The text colour.
 * @param fontFamily The font.
 * @param outside The CSS margin (`margin`).
 * @returns The inline style.
 */
function bodyStyle(color: string, fontFamily: string, outside: number | string): CSSProperties {
	return {
		color,
		fontFamily,
		fontSize: 16,
		lineHeight: '24px',
		margin: outside,
		msoLineHeightRule: 'exactly',
	};
}

/**
 * A paragraph of body text.
 *
 * @param props The paragraph props.
 * @param props.children The inline content.
 * @param props.color The text colour.
 * @param props.fontFamily The font.
 * @param props.spaceAfter The space below, in pixels.
 * @param props.spaceBefore The space above, in pixels; none unless given.
 * @returns The paragraph.
 */
function Text({ children, color, fontFamily, spaceAfter, spaceBefore }: ParagraphProps): ReactNode {
	const style = bodyStyle(color, fontFamily, margin(spaceBefore ?? 0, spaceAfter));
	return <p style={style}>{children}</p>;
}

interface ListProps extends TextProps {
	readonly ordered: boolean;
}

/**
 * A bulleted or numbered list. Classic Outlook ignores a list's padding, so the indent is a
 * margin.
 *
 * @param props The list props.
 * @param props.children The items.
 * @param props.ordered Whether the list is numbered.
 * @param props.color The text colour.
 * @param props.fontFamily The font.
 * @param props.spaceAfter The space below, in pixels.
 * @returns The list.
 */
function List({ children, color, fontFamily, ordered, spaceAfter }: ListProps): ReactNode {
	const style: CSSProperties = {
		...bodyStyle(color, fontFamily, margin(0, spaceAfter)),
		marginLeft: 24,
		padding: 0,
	};
	return ordered ? <ol style={style}>{children}</ol> : <ul style={style}>{children}</ul>;
}

interface ListItemProps {
	readonly children: ReactNode;
	readonly color: string;
	readonly fontFamily: string;
}

/**
 * An item of a list, styled itself because classic Outlook does not pass the list's style on.
 *
 * @param props The item props.
 * @param props.children The inline content.
 * @param props.color The text colour.
 * @param props.fontFamily The font.
 * @returns The item.
 */
function ListItem({ children, color, fontFamily }: ListItemProps): ReactNode {
	return <li style={{ ...bodyStyle(color, fontFamily, 0), margin: '0 0 4px' }}>{children}</li>;
}

export { List, ListItem, Text };
