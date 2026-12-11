ALTER TABLE "contact_bounces" ADD COLUMN "orphaned_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact_opt_outs" ADD COLUMN "orphaned_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact_suppressions" ADD COLUMN "orphaned_since" timestamp with time zone;