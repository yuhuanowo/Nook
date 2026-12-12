CREATE TABLE "companion_episodes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"thread_id" text,
	"day" text NOT NULL,
	"summary" text NOT NULL,
	"mood" text DEFAULT '' NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companion_followups" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"thread_id" text,
	"at" bigint,
	"why" text NOT NULL,
	"done_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companion_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companion_plans" (
	"user_id" text PRIMARY KEY NOT NULL,
	"goal" text NOT NULL,
	"until" text NOT NULL,
	"days" jsonb NOT NULL,
	"progress" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companion_threads" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"distilled_at" bigint
);
--> statement-breakpoint
ALTER TABLE "agent_memory" ADD COLUMN "kind" text DEFAULT 'fact' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_memory" ADD COLUMN "created_at" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_usage" ADD COLUMN "nudges" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "companion_episodes" ADD CONSTRAINT "companion_episodes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_episodes" ADD CONSTRAINT "companion_episodes_thread_id_companion_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."companion_threads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_followups" ADD CONSTRAINT "companion_followups_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_followups" ADD CONSTRAINT "companion_followups_thread_id_companion_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."companion_threads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_messages" ADD CONSTRAINT "companion_messages_thread_id_companion_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."companion_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_messages" ADD CONSTRAINT "companion_messages_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_plans" ADD CONSTRAINT "companion_plans_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_threads" ADD CONSTRAINT "companion_threads_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "companion_episodes_user_idx" ON "companion_episodes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "companion_episodes_fts" ON "companion_episodes" USING gin (to_tsvector('simple', "summary"));--> statement-breakpoint
CREATE INDEX "companion_followups_user_idx" ON "companion_followups" USING btree ("user_id","done_at");--> statement-breakpoint
CREATE INDEX "companion_messages_thread_idx" ON "companion_messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "companion_threads_user_idx" ON "companion_threads" USING btree ("user_id","updated_at");