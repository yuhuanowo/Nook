CREATE TABLE "user_scene_blobs" (
	"scene_id" text PRIMARY KEY NOT NULL,
	"bytes" "bytea" NOT NULL,
	"thumb" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_scenes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"mime" text NOT NULL,
	"thumb_mime" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size" integer NOT NULL,
	"thumb_size" integer NOT NULL,
	"animated" boolean DEFAULT false NOT NULL,
	"light" text NOT NULL,
	"brightness" real NOT NULL,
	"focus_x" real DEFAULT 0.5 NOT NULL,
	"focus_y" real DEFAULT 0.5 NOT NULL,
	"pixelated" boolean DEFAULT false NOT NULL,
	"dim" real DEFAULT 0 NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_scene_blobs" ADD CONSTRAINT "user_scene_blobs_scene_id_user_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."user_scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_scenes" ADD CONSTRAINT "user_scenes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_scenes_user_idx" ON "user_scenes" USING btree ("user_id","created_at");