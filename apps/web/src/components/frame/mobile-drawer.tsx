import type { ReactNode } from 'react';
import { useCallback, useEffect } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';

import { useT } from '@/i18n/use-t';
import type { FrameInfo } from '@/server/frame';

import { closeOnWideScreen, WIDE_SCREEN } from './close-on-wide-screen';
import { Sidebar } from './sidebar';

/**
 * The navigation below `lg` (Design 4): the sidebar, always expanded, in a drawer over the content.
 * It traps the focus, closes on Escape and on a click beside it, and gives the focus back to the
 * menu button; following a link closes it too, and so does a window that becomes wide.
 *
 * @param props The props.
 * @param props.isOpen Whether the drawer is open.
 * @param props.nav The links the user may follow.
 * @param props.onOpenChange Opens or closes the drawer.
 * @returns The drawer.
 */
export function MobileDrawer({
	isOpen,
	nav,
	onOpenChange,
}: Readonly<{
	isOpen: boolean;
	nav: FrameInfo['nav'];
	onOpenChange: (isOpen: boolean) => void;
}>): ReactNode {
	const t = useT();
	const close = useCallback(() => {
		onOpenChange(false);
	}, [onOpenChange]);
	// Closing a closed drawer changes nothing, so it listens all the time.
	useEffect(() => closeOnWideScreen(globalThis.matchMedia(WIDE_SCREEN), close), [close]);
	return (
		<ModalOverlay
			className="fixed inset-0 z-20 bg-overlay lg:hidden"
			isDismissable
			isOpen={isOpen}
			onOpenChange={onOpenChange}
		>
			<Modal className="h-dvh w-fit max-w-[85vw] shadow-card outline-none">
				<Dialog aria-label={t('frame.drawer')} className="h-full overflow-y-auto outline-none">
					<Sidebar nav={nav} onNavigate={close} state="expanded" />
				</Dialog>
			</Modal>
		</ModalOverlay>
	);
}
