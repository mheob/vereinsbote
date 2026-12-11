import type { Db } from '@/server/db/client';
import { auditLog } from '@/server/db/schema';

type AuditAction =
	| 'area.created'
	| 'area.notice_email_changed'
	| 'area.renamed'
	| 'brand.changed'
	| 'connection.created'
	| 'connection.deleted'
	| 'connection.updated'
	| 'contact.bounce_cleared'
	| 'contact.exported'
	| 'contact.opt_out_removed'
	| 'contact.opted_out'
	| 'contact.orphan_deleted'
	| 'contact.suppressed'
	| 'contact.unsubscribe_undone'
	| 'contact.unsubscribed'
	| 'contact.unsuppressed'
	| 'contacts.settings_changed'
	| 'date_rules.address_warned'
	| 'date_rules.missed_warned'
	| 'date_rules.preview_sent'
	| 'date_rules.problem_warned'
	| 'layout.created'
	| 'layout.deleted'
	| 'layout.updated'
	| 'media.copied'
	| 'media.deleted'
	| 'media.uploaded'
	| 'import.members'
	| 'import.partners'
	| 'import.stale_warning'
	| 'occasion.activated'
	| 'occasion.archived'
	| 'occasion.created'
	| 'occasion.deactivated'
	| 'occasion.deleted'
	| 'occasion.mail_released'
	| 'occasion.mail_stopped'
	| 'occasion.updated'
	| 'partner.created'
	| 'partner.deleted'
	| 'partner.updated'
	| 'privacy.settings_changed'
	| 'retention.ran'
	| 'sender.created'
	| 'sender.deleted'
	| 'sender.self_tested'
	| 'sender.system_set'
	| 'sender.updated'
	| 'sending.digest_sent'
	| 'sending.disturbance_warned'
	| 'sending.secret_warned'
	| 'sending.webhook_secret_warned'
	| 'setup.completed'
	| 'template.created'
	| 'template.deleted'
	| 'template.duplicated'
	| 'template.updated'
	| 'user.admin_changed'
	| 'user.area_level_changed'
	| 'user.disabled'
	| 'user.enabled'
	| 'user.invitation_resent'
	| 'user.invited'
	| 'wave.created'
	| 'wave.entry_resent'
	| 'wave.stopped'
	| 'wave.test_sent';

interface AuditEntry {
	/** The acting user, or null for the system. */
	readonly actorUserId: string | null;
	readonly action: AuditAction;
	readonly target?: string;
	/** Never put secrets or e-mail addresses here. */
	readonly details?: Readonly<Record<string, unknown>>;
	readonly at?: Date;
}

/**
 * Appends an entry to the audit log.
 *
 * @param db The database.
 * @param entry What happened; `at` defaults to now.
 */
async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
	await db.insert(auditLog).values({
		action: entry.action,
		actorUserId: entry.actorUserId,
		at: entry.at,
		details: entry.details,
		target: entry.target,
	});
}

export { writeAudit };
export type { AuditAction, AuditEntry };
