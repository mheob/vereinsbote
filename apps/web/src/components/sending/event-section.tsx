import { Calendar as CalendarIcon, ChevronDown } from 'lucide-react';
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a date of @internationalized/date is an immutable value whose class the rule cannot see into */
import type { ReactNode } from 'react';
import { useCallback, useEffect } from 'react';
import type { DateValue } from 'react-aria-components';
import {
	Button,
	Calendar,
	CalendarCell,
	CalendarGrid,
	DateInput,
	DatePicker,
	DateSegment,
	Dialog,
	FieldError,
	Group,
	Heading,
	Input,
	Label,
	Popover,
	Text,
	TextField,
} from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { LabelledCheckbox } from '@/components/contacts/import/labelled-checkbox';
import { dateSegmentClass, inputClass } from '@/components/ui/field';
import { useT } from '@/i18n/use-t';

import type { EventDraft, EventFieldErrors, EventMoment } from './event-input';
import { withAllDay } from './event-input';
import type { EventSectionState } from './flow-event';

const fieldClass = 'flex flex-col gap-1';
const helpClass = 'max-w-2xl text-sm text-fg-muted';
const errorClass = 'text-sm text-danger';
const groupClass =
	'flex w-fit items-center gap-2 rounded-md border border-line-strong py-1 pr-1 pl-3 data-focus-within:outline-2 data-focus-within:outline-offset-2 data-focus-within:outline-focus data-invalid:border-danger';
const iconButtonClass =
	'flex size-8 items-center justify-center rounded-sm outline-none data-focus-visible:outline-2 data-focus-visible:outline-focus data-hovered:bg-surface-muted';
const cellClass =
	'flex size-9 items-center justify-center rounded-sm outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-1 data-focus-visible:outline-focus data-hovered:bg-surface-muted data-outside-month:hidden data-selected:bg-brand data-selected:text-on-brand';

/**
 * A text of the event: title or location.
 *
 * @param props The props.
 * @param props.error The text of its error.
 * @param props.isInvalid Whether it shows its error.
 * @param props.label The label.
 * @param props.onChange Called with the text as typed.
 * @param props.value The text.
 * @returns The field.
 */
function EventTextField({
	error,
	isInvalid,
	label,
	onChange,
	value,
}: Readonly<{
	error: string;
	isInvalid: boolean;
	label: string;
	onChange: (value: string) => void;
	value: string;
}>): ReactNode {
	return (
		<TextField
			className={fieldClass}
			isInvalid={isInvalid}
			isRequired
			onChange={onChange}
			validationBehavior="aria"
			value={value}
		>
			<Label className="font-semibold">{label}</Label>
			<Input autoComplete="off" className={inputClass} />
			<FieldError className={errorClass}>{error}</FieldError>
		</TextField>
	);
}

/**
 * A start or end of the event: React Aria's date picker to the day (all-day) or to the minute, on
 * the club's clock, with a calendar to pick the day from.
 *
 * @param props The props.
 * @param props.allDay Whether the event is all-day.
 * @param props.error The text of its error.
 * @param props.isInvalid Whether it shows its error.
 * @param props.label The label.
 * @param props.onChange Called with the new moment, or null while it is incomplete.
 * @param props.value The moment, or null.
 * @param props.warning A warning that describes the field, or '' for none.
 * @returns The field.
 */
function EventDateField({
	allDay,
	error,
	isInvalid,
	label,
	onChange,
	value,
	warning,
}: Readonly<{
	allDay: boolean;
	error: string;
	isInvalid: boolean;
	label: string;
	onChange: (value: EventMoment | null) => void;
	value: EventMoment | null;
	warning: string;
}>): ReactNode {
	const t = useT();
	const change = useCallback(
		(changed: DateValue | null) => {
			// The picker gives what its granularity takes: a day, or a day with a time.
			onChange(changed === null || 'timeZone' in changed ? null : changed);
		},
		[onChange],
	);
	return (
		<DatePicker
			className={fieldClass}
			granularity={allDay ? 'day' : 'minute'}
			isInvalid={isInvalid}
			isRequired
			onChange={change}
			validationBehavior="aria"
			value={value}
		>
			<Label className="font-semibold">{label}</Label>
			<Group className={groupClass}>
				<DateInput className="flex">
					{(segment) => <DateSegment className={dateSegmentClass} segment={segment} />}
				</DateInput>
				<Button className={iconButtonClass}>
					<CalendarIcon aria-hidden="true" className="size-4 shrink-0" />
				</Button>
			</Group>
			{/* One description: React Aria links the field to it, help and warning alike. */}
			{allDay && warning === '' ? null : (
				<Text className={helpClass} slot="description">
					{allDay ? null : t('send.event.timeHelp')}
					{warning === '' ? null : (
						<span className="block font-semibold text-warning">{warning}</span>
					)}
				</Text>
			)}
			<FieldError className={errorClass}>{error}</FieldError>
			<Popover className="rounded-md border border-line-strong bg-surface p-3 shadow-lg">
				<Dialog className="outline-none">
					<Calendar className="flex flex-col gap-2">
						<header className="flex items-center justify-between gap-2">
							<Button className={iconButtonClass} slot="previous">
								<span className="flex rotate-90">
									<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
								</span>
							</Button>
							<Heading className="font-semibold" />
							<Button className={iconButtonClass} slot="next">
								<span className="flex -rotate-90">
									<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
								</span>
							</Button>
						</header>
						<CalendarGrid className="border-collapse">
							{(date) => <CalendarCell className={cellClass} date={date} />}
						</CalendarGrid>
					</Calendar>
				</Dialog>
			</Popover>
		</DatePicker>
	);
}

/**
 * The fields of a used event: title, location, all-day, start, end and the calendar file.
 *
 * @param props The props.
 * @param props.draft The draft.
 * @param props.errors Which fields show an error.
 * @param props.onChange Called with the changed draft.
 * @param props.startWarning The warning at the start, or '' for none.
 * @returns The fields.
 */
function EventFields({
	draft,
	errors,
	onChange,
	startWarning,
}: Readonly<{
	draft: Readonly<EventDraft>;
	errors: EventFieldErrors;
	onChange: (draft: Readonly<EventDraft>) => void;
	startWarning: string;
}>): ReactNode {
	const t = useT();
	const changeTitle = useCallback(
		(title: string) => {
			onChange({ ...draft, title });
		},
		[draft, onChange],
	);
	const changeLocation = useCallback(
		(location: string) => {
			onChange({ ...draft, location });
		},
		[draft, onChange],
	);
	const changeAllDay = useCallback(
		(allDay: boolean) => {
			onChange(withAllDay(draft, allDay));
		},
		[draft, onChange],
	);
	const changeStart = useCallback(
		(start: EventMoment | null) => {
			onChange({ ...draft, start });
		},
		[draft, onChange],
	);
	const changeEnd = useCallback(
		(end: EventMoment | null) => {
			onChange({ ...draft, end });
		},
		[draft, onChange],
	);
	const changeIcs = useCallback(
		(ics: boolean) => {
			onChange({ ...draft, ics });
		},
		[draft, onChange],
	);
	return (
		<div className="flex max-w-xl flex-col gap-4">
			<EventTextField
				error={t('send.event.titleError')}
				isInvalid={errors.title}
				label={t('send.event.title')}
				onChange={changeTitle}
				value={draft.title}
			/>
			<EventTextField
				error={t('send.event.locationError')}
				isInvalid={errors.location}
				label={t('send.event.location')}
				onChange={changeLocation}
				value={draft.location}
			/>
			<LabelledCheckbox
				isSelected={draft.allDay}
				label={t('send.event.allDay')}
				onChange={changeAllDay}
			/>
			<EventDateField
				allDay={draft.allDay}
				error={t('send.event.startError')}
				isInvalid={errors.start}
				label={t('send.event.start')}
				onChange={changeStart}
				value={draft.start}
				warning={startWarning}
			/>
			<EventDateField
				allDay={draft.allDay}
				error={t(draft.allDay ? 'send.event.endErrorAllDay' : 'send.event.endError')}
				isInvalid={errors.end}
				label={t('send.event.end')}
				onChange={changeEnd}
				value={draft.end}
				warning=""
			/>
			<LabelledCheckbox
				description={t('send.event.icsHelp')}
				isSelected={draft.ics}
				label={t('send.event.ics')}
				onChange={changeIcs}
			/>
		</div>
	);
}

/**
 * The section „Termin“ of the send flow (Design 11.1): „Termin angeben“, then title, location,
 * all-day, start and end, and „Kalendereintrag (.ics) anhängen“. When the template uses an event
 * placeholder the event is required: the box is ticked and cannot be cleared. A field shows its
 * error while the user types, and a new error is announced; what the event still lacks the flow
 * says where it counts and confirms. An event that has begun already is sent, with a warning at
 * its start, announced once (a typo in the year, or a thank-you mail after it).
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.state The draft (used when the template needs an event), the errors of its fields,
 *   whether the template needs an event, and the handler of a change.
 * @returns The section.
 */
export function EventSection({
	announce,
	state,
}: Readonly<{ announce: Announce; state: EventSectionState }>): ReactNode {
	const t = useT();
	const { draft, errors, onChange, past, required } = state;
	const changeUsed = useCallback(
		(used: boolean) => {
			onChange({ ...draft, used });
		},
		[draft, onChange],
	);
	const endErrorKey = draft.allDay ? 'send.event.endErrorAllDay' : 'send.event.endError';
	const errorText = [
		errors.title ? t('send.event.titleError') : '',
		errors.location ? t('send.event.locationError') : '',
		errors.start ? t('send.event.startError') : '',
		errors.end ? t(endErrorKey) : '',
	]
		.filter((text) => text !== '')
		.join(' ');
	useEffect(() => {
		if (errorText !== '') announce(errorText, 'status');
	}, [announce, errorText]);
	const pastText = draft.used && past ? t('send.event.past') : '';
	useEffect(() => {
		if (pastText !== '') announce(pastText, 'status');
	}, [announce, pastText]);
	return (
		<section aria-labelledby="send-event" className="flex flex-col gap-4">
			<h3 className="font-semibold" id="send-event">
				{t('send.event.heading')}
			</h3>
			<p className={helpClass}>{t('send.event.help')}</p>
			<LabelledCheckbox
				description={required ? t('send.event.required') : undefined}
				isReadOnly={required}
				isSelected={draft.used}
				label={t('send.event.use')}
				onChange={changeUsed}
			/>
			{draft.used ? (
				<EventFields draft={draft} errors={errors} onChange={onChange} startWarning={pastText} />
			) : null}
		</section>
	);
}
