CREATE TYPE "public"."task_assigners" AS ENUM('hr', 'managers', 'everyone');--> statement-breakpoint
CREATE TYPE "public"."work_status" AS ENUM('todo', 'doing', 'stuck', 'done');--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"created_by" uuid,
	"title" text NOT NULL,
	"deliverable" text,
	"project" text,
	"link" text,
	"due_date" date NOT NULL,
	"status" "work_status" DEFAULT 'todo' NOT NULL,
	"stuck_reason" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_stuck_reason" CHECK (("tasks"."status" = 'stuck') = ("tasks"."stuck_reason" is not null)),
	CONSTRAINT "tasks_done_at" CHECK (("tasks"."status" = 'done') = ("tasks"."done_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "task_assigners" "task_assigners" DEFAULT 'managers' NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "can_assign" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "responsibilities" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_employees_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_employee_idx" ON "tasks" USING btree ("employee_id","due_date");--> statement-breakpoint
CREATE INDEX "tasks_due_idx" ON "tasks" USING btree ("due_date");