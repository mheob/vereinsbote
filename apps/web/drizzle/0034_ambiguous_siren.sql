CREATE TABLE "contact_key_changes" (
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"contact_id" uuid NOT NULL,
	"from_key" text NOT NULL,
	"kind" text NOT NULL,
	"to_key" text NOT NULL,
	CONSTRAINT "contact_key_changes_contact_id_from_key_to_key_pk" PRIMARY KEY("contact_id","from_key","to_key"),
	CONSTRAINT "contact_key_changes_kind_check" CHECK ("contact_key_changes"."kind" in ('member', 'partner'))
);
--> statement-breakpoint
ALTER TABLE "contact_key_changes" ADD CONSTRAINT "contact_key_changes_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_key_changes_from_idx" ON "contact_key_changes" USING btree ("kind","from_key");