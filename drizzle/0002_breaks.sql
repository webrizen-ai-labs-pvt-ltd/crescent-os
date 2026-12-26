CREATE TYPE "public"."entry_kind" AS ENUM('work', 'break');--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "paid_breaks" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "time_entries" ADD COLUMN "kind" "entry_kind" DEFAULT 'work' NOT NULL;--> statement-breakpoint
ALTER TABLE "time_entries" ADD COLUMN "paid" boolean DEFAULT true NOT NULL;