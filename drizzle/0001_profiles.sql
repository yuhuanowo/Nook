CREATE TABLE "profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"friend_code" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "profiles_friend_code_unique" UNIQUE("friend_code")
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;