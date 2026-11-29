CREATE TABLE "date_rule_days" (
	"day" date NOT NULL,
	"occasion_id" uuid NOT NULL,
	"problem" text,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"warned_at" timestamp with time zone,
	CONSTRAINT "date_rule_days_occasion_id_day_pk" PRIMARY KEY("occasion_id","day"),
	CONSTRAINT "date_rule_days_status_check" CHECK ("date_rule_days"."status" in ('done', 'blocked', 'missed')),
	CONSTRAINT "date_rule_days_problem_check" CHECK (("date_rule_days"."status" = 'blocked') = ("date_rule_days"."problem" is not null))
);
--> statement-breakpoint
CREATE TABLE "date_rule_mails" (
	"contact_id" uuid,
	"contact_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"entry_id" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occasion_date" date NOT NULL,
	"occasion_id" uuid NOT NULL,
	"reason" text,
	"reported_at" timestamp with time zone,
	"state" text NOT NULL,
	"stopped_by_user_id" text,
	"year" integer NOT NULL,
	"years" integer NOT NULL,
	CONSTRAINT "date_rule_mails_state_check" CHECK ("date_rule_mails"."state" in ('mail', 'stopped', 'noAddress')),
	CONSTRAINT "date_rule_mails_reason_check" CHECK (("date_rule_mails"."state" = 'noAddress') = ("date_rule_mails"."reason" is not null) and ("date_rule_mails"."reason" is null or "date_rule_mails"."reason" in ('noEmail', 'invalidEmail')))
);
--> statement-breakpoint
ALTER TABLE "occasions" DROP CONSTRAINT "occasions_trigger_check";--> statement-breakpoint
ALTER TABLE "occasions" ADD COLUMN "active_since" date;--> statement-breakpoint
ALTER TABLE "occasions" ADD COLUMN "date_field" text;--> statement-breakpoint
ALTER TABLE "occasions" ADD COLUMN "group_name" text;--> statement-breakpoint
ALTER TABLE "occasions" ADD COLUMN "rule_start" integer;--> statement-breakpoint
ALTER TABLE "occasions" ADD COLUMN "rule_step" integer;--> statement-breakpoint
ALTER TABLE "occasions" ADD COLUMN "rule_values" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "occasions" ADD COLUMN "send_time" text;--> statement-breakpoint
ALTER TABLE "waves" ADD COLUMN "occasion_day" date;--> statement-breakpoint
ALTER TABLE "date_rule_days" ADD CONSTRAINT "date_rule_days_occasion_id_occasions_id_fk" FOREIGN KEY ("occasion_id") REFERENCES "public"."occasions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "date_rule_mails" ADD CONSTRAINT "date_rule_mails_entry_id_outbox_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."outbox_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "date_rule_mails" ADD CONSTRAINT "date_rule_mails_occasion_id_occasions_id_fk" FOREIGN KEY ("occasion_id") REFERENCES "public"."occasions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "date_rule_mails" ADD CONSTRAINT "date_rule_mails_stopped_by_user_id_user_id_fk" FOREIGN KEY ("stopped_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "date_rule_mails_key_idx" ON "date_rule_mails" USING btree ("occasion_id","contact_key","year");--> statement-breakpoint
CREATE INDEX "date_rule_mails_entry_idx" ON "date_rule_mails" USING btree ("entry_id");--> statement-breakpoint
ALTER TABLE "occasions" ADD CONSTRAINT "occasions_date_field_check" CHECK ("occasions"."date_field" in ('birthDate', 'entryDate'));--> statement-breakpoint
ALTER TABLE "occasions" ADD CONSTRAINT "occasions_date_rule_check" CHECK (("occasions"."trigger" = 'manual' and "occasions"."date_field" is null and "occasions"."rule_start" is null and "occasions"."rule_step" is null and "occasions"."send_time" is null and "occasions"."group_name" is null and "occasions"."active_since" is null and "occasions"."rule_values" = '{}') or ("occasions"."trigger" = 'dateRule' and "occasions"."date_field" is not null and "occasions"."send_time" is not null and "occasions"."kind" = 'personal' and ("occasions"."rule_start" is null) = ("occasions"."rule_step" is null) and ("occasions"."rule_start" is not null or cardinality("occasions"."rule_values") > 0)));--> statement-breakpoint
ALTER TABLE "occasions" ADD CONSTRAINT "occasions_trigger_check" CHECK ("occasions"."trigger" in ('manual', 'dateRule'));