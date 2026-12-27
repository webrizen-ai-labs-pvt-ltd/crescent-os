import { sql } from "drizzle-orm";
import {
    type AnyPgColumn, bigint, boolean, check, customType, date, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("created_at").notNull().defaultNow();
const updatedAt = () => at("updated_at").notNull().defaultNow().$onUpdate(() => new Date());

/* ---------- Sign-in (managed by Better Auth) ---------- */

export const user = pgTable("user", {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
});

export const session = pgTable("session", {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const account = pgTable("account", {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verification = pgTable("verification", {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

export const passkey = pgTable("passkey", {
    id: text("id").primaryKey(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    aaguid: text("aaguid"),
    createdAt: at("created_at").defaultNow(),
}, (t) => [index("passkey_user_idx").on(t.userId), uniqueIndex("passkey_credential_idx").on(t.credentialID)]);

export const rateLimit = pgTable("rate_limit", {
    id: text("id").primaryKey(),
    key: text("key").notNull().unique(),
    count: integer("count").notNull(),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ---------- Company ---------- */

export const roleEnum = pgEnum("role", ["admin", "hr", "employee"]);
export const employmentEnum = pgEnum("employment_type", ["full_time", "part_time", "contractor", "intern"]);
export const employeeStatusEnum = pgEnum("employee_status", ["active", "left"]);
/** A break closes the work entry before it, so the two never overlap. */
export const entryKindEnum = pgEnum("entry_kind", ["work", "break"]);
export const leaveStatusEnum = pgEnum("leave_status", ["pending", "approved", "declined", "cancelled"]);

/** Always exactly one row: one installation serves one company. */
export const company = pgTable("company", {
    id: integer("id").primaryKey().default(1),
    name: text("name").notNull(),
    timezone: text("timezone").notNull(),
    /** 0 = Sunday … 6 = Saturday */
    workDays: integer("work_days").array().notNull().default([1, 2, 3, 4, 5]),
    hoursPerDay: numeric("hours_per_day", { precision: 4, scale: 2, mode: "number" }).notNull().default(8),
    /** For new breaks. Each break keeps the answer it started with. */
    paidBreaks: boolean("paid_breaks").notNull().default(false),
    createdAt: createdAt(),
}, (t) => [check("company_single_row", sql`${t.id} = 1`)]);

export const departments = pgTable("departments", {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
});

export const employees = pgTable("employees", {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").unique().references(() => user.id, { onDelete: "set null" }),
    role: roleEnum("role").notNull().default("employee"),
    status: employeeStatusEnum("status").notNull().default("active"),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    /** Work email, always lower case. */
    email: text("email").notNull().unique(),
    jobTitle: text("job_title").notNull(),
    departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
    managerId: uuid("manager_id").references((): AnyPgColumn => employees.id, { onDelete: "set null" }),
    employmentType: employmentEnum("employment_type").notNull().default("full_time"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    phone: text("phone"),
    personalEmail: text("personal_email"),
    address: text("address"),
    emergencyName: text("emergency_name"),
    emergencyPhone: text("emergency_phone"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
}, (t) => [index("employees_manager_idx").on(t.managerId)]);

export const invites = pgTable("invites", {
    tokenHash: text("token_hash").primaryKey(),
    employeeId: uuid("employee_id").notNull().unique().references(() => employees.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    createdAt: createdAt(),
});

/* ---------- Attendance ---------- */

export const timeEntries = pgTable("time_entries", {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    kind: entryKindEnum("kind").notNull().default("work"),
    /** Counts towards worked hours. Always true for work. */
    paid: boolean("paid").notNull().default(true),
    startedAt: at("started_at").notNull(),
    endedAt: at("ended_at"),
    /** Set when a manager or HR added the entry by hand. */
    addedBy: uuid("added_by").references(() => employees.id, { onDelete: "set null" }),
    note: text("note"),
}, (t) => [
    index("time_entries_employee_idx").on(t.employeeId, t.startedAt),
    index("time_entries_started_idx").on(t.startedAt),
    uniqueIndex("time_entries_one_open").on(t.employeeId).where(sql`${t.endedAt} is null`),
    check("time_entries_order", sql`${t.endedAt} is null or ${t.endedAt} >= ${t.startedAt}`),
]);

/* ---------- Leave ---------- */

export const leaveTypes = pgTable("leave_types", {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    /** Working days per calendar year. Null means no limit. */
    daysPerYear: integer("days_per_year"),
    archived: boolean("archived").notNull().default(false),
});

export const holidays = pgTable("holidays", {
    date: date("date").primaryKey(),
    name: text("name").notNull(),
});

export const leaveRequests = pgTable("leave_requests", {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    typeId: uuid("type_id").notNull().references(() => leaveTypes.id),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    /** Working days, fixed when requested. */
    days: integer("days").notNull(),
    reason: text("reason"),
    status: leaveStatusEnum("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => employees.id, { onDelete: "set null" }),
    decidedAt: at("decided_at"),
    decisionNote: text("decision_note"),
    createdAt: createdAt(),
}, (t) => [
    index("leave_requests_employee_idx").on(t.employeeId, t.startDate),
    check("leave_requests_order", sql`${t.endDate} >= ${t.startDate}`),
]);

/* ---------- Documents ---------- */

export const documents = pgTable("documents", {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null for company documents, which everyone can read. */
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    /** Hidden from the person it is about. */
    hrOnly: boolean("hr_only").notNull().default(false),
    uploadedBy: uuid("uploaded_by").references(() => employees.id, { onDelete: "set null" }),
    createdAt: createdAt(),
}, (t) => [index("documents_employee_idx").on(t.employeeId)]);

/** Kept apart, so listing documents never loads the files. */
export const documentFiles = pgTable("document_files", {
    documentId: uuid("document_id").primaryKey().references(() => documents.id, { onDelete: "cascade" }),
    data: bytea("data").notNull(),
});

/* ---------- Onboarding ---------- */

export const taskOwnerEnum = pgEnum("task_owner", ["person", "manager", "hr"]);

/** The checklist copied for each new person. */
export const onboardingSteps = pgTable("onboarding_steps", {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    details: text("details"),
    owner: taskOwnerEnum("owner").notNull(),
    /** Days after the start date. Negative means before it. */
    dueDays: integer("due_days").notNull(),
    needsFile: boolean("needs_file").notNull().default(false),
});

export const onboardingTasks = pgTable("onboarding_tasks", {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    details: text("details"),
    owner: taskOwnerEnum("owner").notNull(),
    dueDate: date("due_date").notNull(),
    needsFile: boolean("needs_file").notNull().default(false),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    doneAt: at("done_at"),
    doneBy: uuid("done_by").references(() => employees.id, { onDelete: "set null" }),
}, (t) => [index("onboarding_tasks_employee_idx").on(t.employeeId)]);

/* ---------- Audit ---------- */

export const auditLog = pgTable("audit_log", {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: at("at").notNull().defaultNow(),
    actorId: uuid("actor_id").references(() => employees.id, { onDelete: "set null" }),
    /** Kept as text so the log still reads correctly if the person is removed. */
    actorName: text("actor_name").notNull(),
    summary: text("summary").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
});

export type Employee = typeof employees.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type OnboardingStep = typeof onboardingSteps.$inferSelect;
export type OnboardingTask = typeof onboardingTasks.$inferSelect;
export type Company = typeof company.$inferSelect;
export type LeaveStatus = (typeof leaveStatusEnum.enumValues)[number];
