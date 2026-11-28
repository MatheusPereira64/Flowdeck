ALTER TABLE "cards" ADD COLUMN "recurrence" jsonb;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "series_id" uuid;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "recurrence_spawned" boolean DEFAULT false NOT NULL;