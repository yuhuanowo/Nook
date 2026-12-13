CREATE TABLE "study_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"subject_id" text,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"domain" text NOT NULL,
	"excerpt" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"chars" integer DEFAULT 0 NOT NULL,
	"thread_id" text,
	"fetched_at" bigint NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "study_chunks" ADD COLUMN "source_id" text;--> statement-breakpoint
ALTER TABLE "study_sources" ADD CONSTRAINT "study_sources_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_sources_user_idx" ON "study_sources" USING btree ("user_id","subject_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "study_sources_url_idx" ON "study_sources" USING btree ("user_id","url");--> statement-breakpoint
ALTER TABLE "study_chunks" ADD CONSTRAINT "study_chunks_source_id_study_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."study_sources"("id") ON DELETE cascade ON UPDATE no action;