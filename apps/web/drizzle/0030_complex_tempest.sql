CREATE TABLE "invoice_entries" (
	"amount" numeric(14, 2),
	"currency" text,
	"due_date" date,
	"entry_id" uuid PRIMARY KEY NOT NULL,
	"invoice_date" date,
	"note" text DEFAULT '' NOT NULL,
	"number" text NOT NULL,
	"occasion_id" uuid NOT NULL,
	CONSTRAINT "invoice_entries_amount_currency_check" CHECK (("invoice_entries"."amount" is null) = ("invoice_entries"."currency" is null)),
	CONSTRAINT "invoice_entries_amount_check" CHECK ("invoice_entries"."amount" is null or "invoice_entries"."amount" > 0),
	CONSTRAINT "invoice_entries_currency_check" CHECK ("invoice_entries"."currency" is null or "invoice_entries"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "invoice_entries" ADD CONSTRAINT "invoice_entries_entry_id_outbox_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."outbox_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_entries" ADD CONSTRAINT "invoice_entries_occasion_id_occasions_id_fk" FOREIGN KEY ("occasion_id") REFERENCES "public"."occasions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_entries_occasion_number_idx" ON "invoice_entries" USING btree ("occasion_id","number");