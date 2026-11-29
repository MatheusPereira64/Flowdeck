CREATE TABLE "card_dependencies" (
	"card_id" uuid NOT NULL,
	"blocked_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_dependencies_card_id_blocked_by_id_pk" PRIMARY KEY("card_id","blocked_by_id")
);
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "parent_card_id" uuid;--> statement-breakpoint
ALTER TABLE "card_dependencies" ADD CONSTRAINT "card_dependencies_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_dependencies" ADD CONSTRAINT "card_dependencies_blocked_by_id_cards_id_fk" FOREIGN KEY ("blocked_by_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_deps_blocker_idx" ON "card_dependencies" USING btree ("blocked_by_id");