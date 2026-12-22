ALTER TABLE "focus_sessions" ADD COLUMN "leaves" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD COLUMN "away_ms" integer DEFAULT 0 NOT NULL;