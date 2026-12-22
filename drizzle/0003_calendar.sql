CREATE TABLE "calendar_items" (
	"link_id" text NOT NULL,
	"kind" text NOT NULL,
	"local_id" text NOT NULL,
	"remote_id" text NOT NULL,
	"etag" text NOT NULL,
	"local_version" bigint NOT NULL,
	"duration_ms" bigint,
	CONSTRAINT "calendar_items_link_id_kind_local_id_pk" PRIMARY KEY("link_id","kind","local_id")
);
--> statement-breakpoint
CREATE TABLE "calendar_links" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"label" text NOT NULL,
	"config" jsonb NOT NULL,
	"sync_exams" boolean DEFAULT true NOT NULL,
	"sync_tasks" boolean DEFAULT true NOT NULL,
	"last_sync_at" bigint,
	"last_error" text,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_items" ADD CONSTRAINT "calendar_items_link_id_calendar_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."calendar_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_links" ADD CONSTRAINT "calendar_links_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_links_user_idx" ON "calendar_links" USING btree ("user_id");