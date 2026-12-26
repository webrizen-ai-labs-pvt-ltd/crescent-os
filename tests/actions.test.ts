import { and, eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Real actions against a real database. Only the browser session and Next.js request helpers are replaced.
const current = vi.hoisted(() => ({ id: "" }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/auth", () => ({ appUrl: new URL("http://localhost:3000") }));
vi.mock("@/lib/session", async () => {
    const { db } = await import("@/db");
    const { company, employees } = await import("@/db/schema");
    return {
        getCompany: async () => (await db.select().from(company))[0],
        requireViewer: async (allowed: (v: unknown) => boolean = () => true) => {
            const [me] = await db.select().from(employees).where(eq(employees.id, current.id));
            const reports = await db.select({ id: employees.id }).from(employees).where(eq(employees.managerId, me.id));
            const viewer = { ...me, reports: new Set(reports.map((r) => r.id)) };
            if (!allowed(viewer)) throw new Error("not allowed");
            return viewer;
        },
    };
});

import { clockIn, clockOut, saveEntry } from "@/actions/attendance";
import { cancelLeave, decideLeave, requestLeave } from "@/actions/leave";
import { markAsLeft, updateDetails, updatePerson } from "@/actions/people";
import { db } from "@/db";
import { runMigrations } from "@/db/migrate";
import { company, employees, holidays, leaveRequests, leaveTypes, timeEntries, user } from "@/db/schema";
import { allow } from "@/lib/throttle";

const form = (fields: Record<string, string>) => Object.entries(fields).reduce((data, [k, v]) => (data.append(k, v), data), new FormData());
const as = (id: string) => { current.id = id; };
let admin: string, hr: string, boss: string, staff: string, annual: string;

beforeAll(async () => {
    if (!process.env.DATABASE_URL?.endsWith("_test")) throw new Error("Refusing to wipe a database whose name doesn't end in _test");
    await runMigrations(process.env.DATABASE_URL);
});

beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await db.execute(sql`truncate company, employees, departments, leave_types, holidays, "user", audit_log, rate_limit cascade`);
    await db.insert(company).values({ name: "Test", timezone: "Asia/Kolkata" });
    const add = async (first: string, role: "admin" | "hr" | "employee", managerId?: string) => {
        await db.insert(user).values({ id: first, name: first, email: `${first}@x.test` });
        return (await db.insert(employees).values({ userId: first, firstName: first, lastName: "T", email: `${first}@x.test`, role, jobTitle: "Job", startDate: "2026-01-01", managerId }).returning())[0].id;
    };
    admin = await add("admin", "admin");
    hr = await add("hr", "hr");
    boss = await add("boss", "employee");
    staff = await add("staff", "employee", boss);
    annual = (await db.insert(leaveTypes).values({ name: "Annual", daysPerYear: 5 }).returning())[0].id;
});

const ask = (startDate: string, endDate: string) => requestLeave({}, form({ typeId: annual, startDate, endDate }));
const onlyRequest = async () => (await db.select().from(leaveRequests))[0];

describe("leave", () => {
    it("skips weekends and holidays, then enforces the allowance", async () => {
        await db.insert(holidays).values({ date: "2030-01-01", name: "New Year" });
        as(staff);
        expect(await ask("2029-12-31", "2030-01-02")).toEqual({ error: expect.stringContaining("calendar year") });
        expect(await ask("2030-01-01", "2030-01-06")).toEqual({ ok: "Requested 3 working days" });
        expect(await ask("2030-02-04", "2030-02-06")).toEqual({ error: expect.stringContaining("2 left") });
        expect(await ask("2030-01-04", "2030-01-07")).toEqual({ error: expect.stringContaining("overlaps") });
    });
    it("can't be double-booked by simultaneous requests", async () => {
        as(staff);
        const results = await Promise.all([ask("2030-03-04", "2030-03-05"), ask("2030-03-04", "2030-03-05"), ask("2030-03-05", "2030-03-06")]);
        expect(results.filter((r) => r.ok)).toHaveLength(1);
    });
    it("is decided once, only by someone above", async () => {
        as(staff);
        await ask("2030-03-04", "2030-03-05");
        const { id } = await onlyRequest();
        const approve = () => decideLeave({}, form({ id, decision: "approved" }));
        expect(await approve()).toEqual({ error: "You can't decide this request." });
        as(boss);
        expect(await approve()).toEqual({ ok: "Leave approved" });
        as(hr);
        expect((await approve()).error).toContain("already decided");
    });
    it("can only be cancelled by its owner", async () => {
        as(staff);
        await ask("2030-03-04", "2030-03-05");
        const { id } = await onlyRequest();
        as(boss);
        expect((await cancelLeave({}, form({ id }))).error).toBeTruthy();
        as(staff);
        expect(await cancelLeave({}, form({ id }))).toEqual({ ok: "Leave cancelled" });
    });
});

describe("attendance", () => {
    it("allows one open entry, even for a double click", async () => {
        as(staff);
        const results = await Promise.all([clockIn(), clockIn()]);
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect(await clockOut()).toEqual({ ok: "Clocked out" });
        expect((await clockOut()).error).toBeTruthy();
    });
    it("stores corrections in the company time zone and refuses overlaps", async () => {
        const fields = { employeeId: staff, date: "2026-03-02", start: "22:00", end: "06:00", note: "Night shift" };
        as(staff);
        expect((await saveEntry({}, form(fields))).error).toContain("manager or HR");
        as(boss);
        expect(await saveEntry({}, form(fields))).toEqual({ ok: "Time saved" });
        const [entry] = await db.select().from(timeEntries);
        expect(entry.startedAt.toISOString()).toBe("2026-03-02T16:30:00.000Z");
        expect(entry.endedAt?.toISOString()).toBe("2026-03-03T00:30:00.000Z");
        expect((await saveEntry({}, form({ ...fields, date: "2026-03-03", start: "05:00", end: "07:00" }))).error).toContain("overlaps");
        expect(await saveEntry({}, form({ ...fields, entryId: entry.id, end: "05:00" }))).toEqual({ ok: "Time saved" });
        expect((await saveEntry({}, form({ ...fields, date: "2099-01-01" }))).error).toContain("future");
    });
});

describe("people", () => {
    const job = (id: string, extra: Record<string, string> = {}) => form({ id, firstName: "New", lastName: "T", email: "new@x.test", jobTitle: "Job", employmentType: "full_time", startDate: "2026-01-01", ...extra });
    const get = async (id: string) => (await db.select().from(employees).where(eq(employees.id, id)))[0];

    it("doesn't let HR change admins or hand out roles", async () => {
        as(hr);
        expect((await updatePerson({}, job(admin))).error).toBeTruthy();
        expect(await updatePerson({}, job(staff, { role: "admin" }))).toEqual({ ok: "Changes saved" });
        expect((await get(staff)).role).toBe("employee");
    });
    it("keeps the sign-in address in step with the record", async () => {
        as(hr);
        await updatePerson({}, job(staff));
        expect((await db.select().from(user).where(eq(user.id, "staff")))[0].email).toBe("new@x.test");
        expect((await updatePerson({}, job(boss))).error).toContain("already uses");
    });
    it("refuses reporting loops", async () => {
        as(hr);
        expect((await updatePerson({}, job(boss, { managerId: staff }))).error).toContain("reports to this person");
        expect((await updatePerson({}, job(boss, { managerId: boss }))).error).toContain("reports to this person");
    });
    it("keeps at least one admin", async () => {
        as(admin);
        expect((await updatePerson({}, job(admin, { role: "employee" }))).error).toContain("only admin");
    });
    it("only lets people edit their own details", async () => {
        as(boss);
        expect((await updateDetails({}, form({ id: staff, phone: "1" }))).error).toBeTruthy();
        as(staff);
        expect(await updateDetails({}, form({ id: staff, phone: "1" }))).toEqual({ ok: "Changes saved" });
    });
    it("hands over reports and closes open work when someone leaves", async () => {
        as(boss);
        await clockIn();
        await db.update(employees).set({ managerId: hr }).where(eq(employees.id, boss));
        as(admin);
        expect((await markAsLeft({}, form({ id: boss, endDate: "2026-12-01" }))).ok).toBeTruthy();
        expect((await get(staff)).managerId).toBe(hr);
        expect(await db.select().from(timeEntries).where(and(eq(timeEntries.employeeId, boss), sql`ended_at is null`))).toHaveLength(0);
    });
    it("blocks non-HR entirely", async () => {
        as(staff);
        expect((await updatePerson({}, job(staff))).error).toBeTruthy();
    });
});

describe("limits", () => {
    it("hold under simultaneous calls, per key, and recover", async () => {
        const results = await Promise.all(Array.from({ length: 8 }, () => allow("t", "a", 3, 60_000)));
        expect(results.filter(Boolean)).toHaveLength(3);
        expect(await allow("t", "b", 3, 60_000)).toBe(true);
        await db.execute(sql`update rate_limit set last_request = last_request - 61000`);
        expect(await allow("t", "a", 3, 60_000)).toBe(true);
    });
});
