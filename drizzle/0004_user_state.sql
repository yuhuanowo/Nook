CREATE TABLE "user_state" (
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"at" bigint NOT NULL,
	"value" jsonb NOT NULL,
	CONSTRAINT "user_state_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "user_state" ADD CONSTRAINT "user_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;