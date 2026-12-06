ALTER TABLE "attachments" DROP CONSTRAINT "attachments_type_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "entry_id" uuid;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entry_id_outbox_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."outbox_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachments_entry_idx" ON "attachments" USING btree ("entry_id");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entry_wave_check" CHECK ("attachments"."entry_id" is null or "attachments"."wave_id" is not null);--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_type_check" CHECK ("attachments"."type" in ('application/pdf', 'image/jpeg', 'image/png', 'application/xml'));