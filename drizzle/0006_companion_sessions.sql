CREATE TABLE "companion_session_entries" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "companion_session_entries_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_key" text NOT NULL,
	"session_id" text NOT NULL,
	"subpath" text DEFAULT '' NOT NULL,
	"uuid" text,
	"entry" jsonb NOT NULL,
	"at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_usage" ADD COLUMN "cost_micros" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "companion_threads" ADD COLUMN "session_id" text;--> statement-breakpoint
CREATE INDEX "companion_session_entries_key_idx" ON "companion_session_entries" USING btree ("project_key","session_id","subpath","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "companion_session_entries_uuid_idx" ON "companion_session_entries" USING btree ("project_key","session_id","subpath","uuid");