CREATE TABLE "quiz_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"quiz_id" text NOT NULL,
	"answers" jsonb NOT NULL,
	"results" jsonb NOT NULL,
	"score" double precision NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"subject_id" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"questions" jsonb,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"thread_id" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_mistakes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"subject_id" text,
	"quiz_id" text,
	"question" jsonb NOT NULL,
	"given" text DEFAULT '' NOT NULL,
	"times" integer DEFAULT 1 NOT NULL,
	"right_streak" integer DEFAULT 0 NOT NULL,
	"resolved_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "study_chunks" ADD COLUMN "item_id" text;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quiz_id_study_items_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."study_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_items" ADD CONSTRAINT "study_items_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_mistakes" ADD CONSTRAINT "study_mistakes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_mistakes" ADD CONSTRAINT "study_mistakes_quiz_id_study_items_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."study_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quiz_attempts_quiz_idx" ON "quiz_attempts" USING btree ("quiz_id","created_at");--> statement-breakpoint
CREATE INDEX "study_items_user_idx" ON "study_items" USING btree ("user_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "study_mistakes_user_idx" ON "study_mistakes" USING btree ("user_id","resolved_at","updated_at");--> statement-breakpoint
ALTER TABLE "study_chunks" ADD CONSTRAINT "study_chunks_item_id_study_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."study_items"("id") ON DELETE cascade ON UPDATE no action;