import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useMemo, useRef } from 'react';
import type { Key } from 'react-aria-components';
import {
	Button,
	GridList,
	GridListItem,
	Label,
	ListBox,
	ListBoxItem,
	Popover,
	Select,
	SelectValue,
} from 'react-aria-components';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { Card, CardBody } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { optionClass, popoverClass, selectButtonClass } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import type { LibraryPage } from '@/functions/images';
import { useT } from '@/i18n/use-t';

import { DeleteImageDialog } from './delete-image-dialog';
import { imageGridClass, ImageSummary, imageItemClass } from './image-summary';
import { ImageUpload } from './image-upload';
import { RenameImageDialog } from './rename-image-dialog';
import { useLibrary } from './use-library';

/**
 * The image library of the areas a user may read: an area select, the upload for editors and
 * the images as a grid list with rename and delete. Every change reloads the area and is
 * announced in a live region; after a deletion the focus moves to the list's heading.
 *
 * @param props The props.
 * @param props.initial What the route's loader loaded.
 * @returns The library.
 */
export function ImageLibrary({ initial }: Readonly<{ initial: Readonly<LibraryPage> }>): ReactNode {
	const t = useT();
	const { failed, loading, page, reload } = useLibrary(initial);
	const [announcement, announce] = useAnnouncer();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const current = page ?? initial;
	const areaId = current.areaId ?? undefined;
	const area = current.areas.find(({ id }) => id === areaId);
	const target = useMemo(() => ({ areaId: areaId ?? '', purpose: 'library' as const }), [areaId]);
	const emptyState = useCallback(() => <EmptyState>{t('images.empty')}</EmptyState>, [t]);
	const onAreaChange = useCallback(
		(key: Key | null) => {
			if (typeof key === 'string') startTransition(async () => reload(key));
		},
		[reload],
	);
	const onUploaded = useCallback(() => {
		startTransition(async () => reload(areaId));
	}, [areaId, reload]);
	const onChanged = useCallback(
		(deletedName: string | null) => {
			startTransition(async () => {
				await reload(areaId);
				if (deletedName !== null) headingRef.current?.focus();
			});
		},
		[areaId, reload],
	);
	const onRenamed = useCallback(() => {
		onChanged(null);
	}, [onChanged]);
	if (area === undefined) return <Notice tone="info">{t('images.forbiddenText')}</Notice>;
	return (
		<>
			<Card as="div">
				<CardBody>
					<Select className="flex max-w-sm flex-col gap-1" onChange={onAreaChange} value={area.id}>
						<Label className="font-semibold">{t('images.areaLabel')}</Label>
						<Button className={selectButtonClass}>
							<SelectValue />
							<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
						</Button>
						<Popover className={popoverClass}>
							<ListBox className="outline-none">
								{current.areas.map(({ id, name }) => (
									<ListBoxItem className={optionClass} id={id} key={id}>
										{name}
									</ListBoxItem>
								))}
							</ListBox>
						</Popover>
					</Select>
					{area.canEdit && current.storageReady ? (
						<ImageUpload allowSvg={false} onUploaded={onUploaded} target={target} />
					) : null}
				</CardBody>
			</Card>
			{current.storageReady ? null : (
				<Notice title={t('images.storageMissing')} tone="warning">
					{t('images.storageMissingText')}
				</Notice>
			)}
			<Announcements announcement={announcement} />
			{failed ? (
				<Notice role="alert" tone="danger">
					{t('auth.requestFailed')}
				</Notice>
			) : null}
			<Card labelledBy="image-list">
				<div className="border-b border-line px-5 py-4">
					<h2
						className="text-base font-semibold outline-none"
						id="image-list"
						ref={headingRef}
						tabIndex={-1}
					>
						{t('images.listLabel', { area: area.name })}
					</h2>
				</div>
				<CardBody>
					<GridList
						aria-busy={loading}
						aria-label={t('images.listLabel', { area: area.name })}
						className={`${imageGridClass} data-empty:block`}
						layout="grid"
						renderEmptyState={emptyState}
					>
						{current.images.map((image) => (
							<GridListItem
								className={imageItemClass}
								id={image.id}
								key={image.id}
								textValue={image.name}
							>
								<ImageSummary image={image} />
								{area.canEdit ? (
									<div className="flex flex-wrap gap-2">
										<RenameImageDialog announce={announce} image={image} onChanged={onRenamed} />
										<DeleteImageDialog announce={announce} image={image} onChanged={onChanged} />
									</div>
								) : null}
							</GridListItem>
						))}
					</GridList>
				</CardBody>
			</Card>
		</>
	);
}
