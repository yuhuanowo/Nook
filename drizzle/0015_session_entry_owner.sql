ALTER TABLE "companion_session_entries" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "companion_session_entries" ADD CONSTRAINT "companion_session_entries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "companion_session_entries_user_idx" ON "companion_session_entries" USING btree ("user_id");--> statement-breakpoint
UPDATE "companion_session_entries" e SET "user_id" = t."user_id" FROM "companion_threads" t WHERE t."session_id" = e."session_id";--> statement-breakpoint
DELETE FROM "companion_session_entries" WHERE "user_id" IS NULL;
