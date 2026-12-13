CREATE TABLE "study_deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"action" jsonb,
	"thread_id" text,
	"created_at" bigint NOT NULL,
	"seen_at" bigint
);
--> statement-breakpoint
CREATE TABLE "study_schedules" (
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"time" text DEFAULT '20:00' NOT NULL,
	"weekday" integer DEFAULT 0 NOT NULL,
	"tz" integer DEFAULT 480 NOT NULL,
	"last_day" text,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "study_schedules_user_id_kind_pk" PRIMARY KEY("user_id","kind")
);
--> statement-breakpoint
ALTER TABLE "study_mistakes" ADD COLUMN "due_at" bigint;--> statement-breakpoint
ALTER TABLE "study_mistakes" ADD COLUMN "box" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "study_deliveries" ADD CONSTRAINT "study_deliveries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_schedules" ADD CONSTRAINT "study_schedules_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_deliveries_user_idx" ON "study_deliveries" USING btree ("user_id","seen_at","created_at");