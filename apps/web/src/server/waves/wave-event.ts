/*
 * The event of a manual wave (sub-plan 6b, Design 11) as the confirmation, the summary, the test
 * mail, the Graph size probe and the preparer need it: checked on the club's today, and its `.ics`
 * among the files of a mail, always last. The `.ics` of a wave's mails comes from the stored event
 * with the wave's id and creation, so every mail and every retry carries the same bytes.
 */
import { todayInClubZone } from '@/server/contacts/calendar';
import type { WaveEvent } from '@/server/events/event';
import { checkEvent } from '@/server/events/event';
import { icsAttachments } from '@/server/events/ics';
import type { AttachmentType, MailAttachment } from '@/server/sending/transport';

/** A file as the Graph size probe of a wave counts it. */
type ProbeFile = Readonly<{ name: string; size: number; type: AttachmentType }>;

/** The wave id in the probe's `.ics`: every UUID has the length of the real one. */
const STAND_IN_WAVE_ID = '00000000-0000-0000-0000-000000000000';

/**
 * The event of a wave as `checkEvent` leaves it, on the club's today.
 *
 * @param event The event as typed, or null.
 * @param now The instant.
 * @returns The trimmed event (null for none), or `invalid`.
 */
function checkedEvent(event: Readonly<WaveEvent> | null, now: Date): WaveEvent | null | 'invalid' {
	if (event === null) return null;
	const checked = checkEvent(event, todayInClubZone(now));
	return checked.ok ? checked.event : 'invalid';
}

/**
 * The files the Graph size probe of a wave counts: the chosen files, then the `.ics` of its event
 * as long as the preparer's (a stand-in wave id, the time stamp `now`).
 *
 * @param files The chosen files.
 * @param event The checked event, or null.
 * @param at The origin of the app and the instant.
 * @returns The files, the `.ics` last.
 */
function probeFiles(
	files: readonly ProbeFile[],
	event: Readonly<WaveEvent> | null,
	at: Readonly<{ appOrigin: string; now: Date }>,
): ProbeFile[] {
	const meta = { host: new URL(at.appOrigin).host, stamp: at.now, waveId: STAND_IN_WAVE_ID };
	const calendar = icsAttachments(event, meta).map(({ bytes, contentType, filename }) => ({
		name: filename,
		size: bytes.byteLength,
		type: contentType,
	}));
	return [...files, ...calendar];
}

/**
 * The `.ics` every mail of a wave carries: its UID from the wave's id and the host of `APP_URL`, its
 * DTSTAMP the wave's creation.
 *
 * @param wave The wave: its id, its stored event and when it was made.
 * @param host The host of `APP_URL`.
 * @returns The file, or none for a wave without an event or an event without a file.
 */
function waveEventFiles(
	wave: Readonly<{ id: string; event: WaveEvent | null; createdAt: Date }>,
	host: string,
): MailAttachment[] {
	return icsAttachments(wave.event, { host, stamp: wave.createdAt, waveId: wave.id });
}

/**
 * The `.ics` of a test mail (ruling R22): no wave exists yet, so its UID has a random id and its
 * DTSTAMP is the time of the mail.
 *
 * @param event The checked event of the flow, or null.
 * @param appOrigin The origin of the app.
 * @param now The instant.
 * @returns The file, or none.
 */
function testMailEventFiles(
	event: Readonly<WaveEvent> | null,
	appOrigin: string,
	now: Date,
): MailAttachment[] {
	const meta = { host: new URL(appOrigin).host, stamp: now, waveId: crypto.randomUUID() };
	return icsAttachments(event, meta);
}

export { checkedEvent, probeFiles, testMailEventFiles, waveEventFiles };
export type { ProbeFile };
// Re-exported so that the modules of the waves name the event without one more dependency.
export type { WaveEvent } from '@/server/events/event';
