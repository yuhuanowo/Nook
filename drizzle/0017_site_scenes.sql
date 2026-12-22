CREATE TABLE "site_scene_files" (
	"scene_id" text NOT NULL,
	"path" text NOT NULL,
	"hash" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"bytes" "bytea" NOT NULL,
	CONSTRAINT "site_scene_files_scene_id_path_pk" PRIMARY KEY("scene_id","path")
);
--> statement-breakpoint
CREATE TABLE "site_scenes" (
	"id" text PRIMARY KEY NOT NULL,
	"definition" jsonb NOT NULL,
	"pack_name" text NOT NULL,
	"position" integer NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"size" integer NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_scene_files" ADD CONSTRAINT "site_scene_files_scene_id_site_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."site_scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_scene_files_hash_idx" ON "site_scene_files" USING btree ("hash");