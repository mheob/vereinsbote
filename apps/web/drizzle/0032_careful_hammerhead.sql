CREATE TABLE "privacy_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"send_log_months" integer DEFAULT 6 NOT NULL,
	"audit_log_months" integer DEFAULT 12 NOT NULL,
	"orphan_months" integer DEFAULT 12 NOT NULL,
	CONSTRAINT "privacy_settings_singleton_check" CHECK ("privacy_settings"."id"),
	CONSTRAINT "privacy_settings_send_log_months_check" CHECK ("privacy_settings"."send_log_months" between 1 and 24),
	CONSTRAINT "privacy_settings_audit_log_months_check" CHECK ("privacy_settings"."audit_log_months" between 3 and 36),
	CONSTRAINT "privacy_settings_orphan_months_check" CHECK ("privacy_settings"."orphan_months" between 1 and 36)
);
