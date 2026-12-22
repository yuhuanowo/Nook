CREATE TABLE "study_blobs" (
	"file_id" text PRIMARY KEY NOT NULL,
	"bytes" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_chunks" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"file_id" text,
	"subject_id" text,
	"page" integer DEFAULT 1 NOT NULL,
	"ord" integer DEFAULT 0 NOT NULL,
	"text" text NOT NULL,
	"embedding" real[],
	"embed_model" text
);
--> statement-breakpoint
CREATE TABLE "study_files" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"subject_id" text,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"kind" text NOT NULL,
	"size" integer NOT NULL,
	"status" text DEFAULT 'processing' NOT NULL,
	"error" text,
	"pages" integer DEFAULT 0 NOT NULL,
	"chars" integer DEFAULT 0 NOT NULL,
	"page_info" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"job_id" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"thread_id" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"progress" double precision DEFAULT 0 NOT NULL,
	"result" jsonb,
	"error" text,
	"seen" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "companion_episodes" ADD COLUMN "embedding" real[];--> statement-breakpoint
ALTER TABLE "study_blobs" ADD CONSTRAINT "study_blobs_file_id_study_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."study_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_chunks" ADD CONSTRAINT "study_chunks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_chunks" ADD CONSTRAINT "study_chunks_file_id_study_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."study_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_files" ADD CONSTRAINT "study_files_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_jobs" ADD CONSTRAINT "study_jobs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_chunks_file_idx" ON "study_chunks" USING btree ("file_id","page","ord");--> statement-breakpoint
CREATE INDEX "study_chunks_user_idx" ON "study_chunks" USING btree ("user_id","subject_id");--> statement-breakpoint
CREATE INDEX "study_chunks_fts" ON "study_chunks" USING gin (to_tsvector('simple', "text"));--> statement-breakpoint
CREATE INDEX "study_files_user_idx" ON "study_files" USING btree ("user_id","subject_id","created_at");--> statement-breakpoint
CREATE INDEX "study_jobs_user_idx" ON "study_jobs" USING btree ("user_id","created_at");