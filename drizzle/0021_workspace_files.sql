CREATE TABLE "user_workspace_files" (
	"user_id" text NOT NULL,
	"path" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"size" integer NOT NULL,
	"mime" text DEFAULT 'application/octet-stream' NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "user_workspace_files_user_id_path_pk" PRIMARY KEY("user_id","path")
);
--> statement-breakpoint
ALTER TABLE "user_workspace_files" ADD CONSTRAINT "user_workspace_files_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;