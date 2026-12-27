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

import { clockIn, clockOut, endBreak, saveEntry, startBreak } from "@/actions/attendance";
import { cancelLeave, decideLeave, requestLeave } from "@/actions/leave";
import { addDocument, removeDocument } from "@/actions/documents";
import { addTask, finishTask, reopenTask, saveStep, startOnboarding } from "@/actions/onboarding";
import { GET as exportTime } from "@/app/(app)/attendance/export/route";
import { GET as download } from "@/app/(app)/documents/[id]/route";
import { markAsLeft, updateDetails, updatePerson } from "@/actions/people";
import { db } from "@/db";
import { runMigrations } from "@/db/migrate";
import { auditLog, company, documentFiles, documents, employees, holidays, leaveRequests, leaveTypes, onboardingSteps, onboardingTasks, timeEntries, user } from "@/db/schema";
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
    await db.execute(sql`truncate company, employees, departments, leave_types, holidays, documents, onboarding_steps, "user", audit_log, rate_limit cascade`);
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
    it("swaps work and breaks without gaps, and clocking out ends a break", async () => {
        as(staff);
        expect((await startBreak()).error).toContain("Clock in");
        await clockIn();
        expect((await endBreak()).error).toContain("not on a break");
        const both = await Promise.all([startBreak(), startBreak()]);
        expect(both.filter((r) => r.ok)).toHaveLength(1);
        expect((await clockIn()).error).toBeTruthy();
        expect((await endBreak()).ok).toBeTruthy();
        await db.update(company).set({ paidBreaks: true });
        await startBreak();
        expect((await clockOut()).ok).toBeTruthy();
        const rows = await db.select().from(timeEntries).orderBy(timeEntries.startedAt);
        expect(rows.map((r) => [r.kind, r.paid])).toEqual([["work", true], ["break", false], ["work", true], ["break", true]]);
        for (let i = 1; i < rows.length; i++) expect(rows[i].startedAt).toEqual(rows[i - 1].endedAt);
        expect(rows.every((r) => r.endedAt)).toBe(true);
    });
    it("splits work around a break added later, and lets the break be corrected to the minute", async () => {
        const at = (clock: string) => new Date(`2026-03-02T${clock}+05:30`);
        await db.insert(timeEntries).values({ employeeId: staff, startedAt: at("09:00:10"), endedAt: at("17:00:40"), note: "Office" });
        as(boss);
        const lunch = { employeeId: staff, kind: "break", date: "2026-03-02", start: "12:00", end: "12:30", note: "Lunch" };
        expect(await saveEntry({}, form(lunch))).toEqual({ ok: "Break saved" });
        const rows = () => db.select().from(timeEntries).orderBy(timeEntries.startedAt);
        expect((await rows()).map((r) => [r.kind, r.paid, r.startedAt, r.endedAt])).toEqual([
            ["work", true, at("09:00:10"), at("12:00:00")], ["break", false, at("12:00:00"), at("12:30:00")], ["work", true, at("12:30:00"), at("17:00:40")],
        ]);
        // Live breaks start on a second, not a minute. Saving the same times again must not clash, and paid stays as it was.
        const [first, rest] = await rows();
        await db.update(timeEntries).set({ endedAt: at("12:00:25") }).where(eq(timeEntries.id, first.id));
        await db.update(timeEntries).set({ startedAt: at("12:00:25") }).where(eq(timeEntries.id, rest.id));
        await db.update(company).set({ paidBreaks: true });
        expect(await saveEntry({}, form({ ...lunch, entryId: rest.id, end: "12:20" }))).toEqual({ ok: "Break saved" });
        const fixed = (await rows())[1];
        expect([fixed.paid, fixed.startedAt, fixed.endedAt]).toEqual([false, at("12:00:25"), at("12:20:00")]);
        expect((await saveEntry({}, form({ ...lunch, entryId: fixed.id, end: "13:00" }))).error).toContain("overlaps");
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

describe("documents", () => {
    const pdf = (body = "%PDF-1.7 hello", name = "contract.pdf") => new File([body], name, { type: "application/pdf" });
    const upload = (fields: Record<string, string>, file = pdf()) => { const data = form(fields); data.append("file", file); return addDocument({}, data); };
    const open = async (id: string) => download(new Request("http://x"), { params: Promise.resolve({ id }) });
    const only = async () => (await db.select().from(documents))[0];

    it("come back byte for byte, to the person and HR but not the manager", async () => {
        const raw = new Uint8Array([...new TextEncoder().encode("%PDF-"), 0, 255, 10, 13, 128]);
        as(hr);
        expect(await upload({ employeeId: staff }, new File([raw], "contract.pdf"))).toEqual({ ok: "Document added" });
        const { id, name } = await only();
        expect(name).toBe("contract");
        const results = [];
        for (const who of [admin, hr, staff, boss]) { as(who); results.push(await open(id)); }
        expect(results.map((r) => r.status)).toEqual([200, 200, 200, 404]);
        expect(new Uint8Array(await results[2].arrayBuffer())).toEqual(raw);
        expect(results[2].headers.get("content-disposition")).toContain("attachment");
        // The person opening their own file isn't logged.
        expect((await db.select().from(auditLog)).filter((row) => row.summary.startsWith("Opened"))).toHaveLength(2);
        expect((await open("nonsense")).status).toBe(404);
    });
    it("marked HR only stay hidden from the person", async () => {
        as(hr);
        await upload({ employeeId: staff, hrOnly: "on" });
        const { id } = await only();
        as(staff);
        expect((await open(id)).status).toBe(404);
        expect((await removeDocument({}, form({ id }))).error).toBeTruthy();
    });
    it("refuse other people, fake files and big files", async () => {
        as(boss);
        expect((await upload({ employeeId: staff })).error).toBeTruthy();
        expect((await upload({})).error).toBeTruthy();
        as(hr);
        expect((await upload({ employeeId: admin })).error).toBeTruthy();
        as(staff);
        expect((await upload({ employeeId: staff }, pdf("<script>"))).error).toContain("Use a PDF");
        expect((await upload({ employeeId: staff }, pdf(""))).error).toBe("Choose a file.");
        expect((await upload({ employeeId: staff }, pdf(`%PDF-${"x".repeat(4 * 1024 * 1024)}`))).error).toContain("over 4 MB");
        expect(await db.select().from(documents)).toHaveLength(0);
    });
    it("are deleted together with the file", async () => {
        as(staff);
        await upload({ employeeId: staff });
        expect(await removeDocument({}, form({ id: (await only()).id }))).toEqual({ ok: "Document deleted" });
        expect(await db.select().from(documentFiles)).toHaveLength(0);
    });
});

describe("onboarding", () => {
    const steps = () => db.insert(onboardingSteps).values([
        { title: "Laptop", owner: "manager", dueDays: -1 }, { title: "Photo ID", owner: "person", dueDays: 3, needsFile: true },
    ]);
    const task = async (title: string) => (await db.select().from(onboardingTasks).where(eq(onboardingTasks.title, title)))[0];
    const start = () => startOnboarding({}, form({ id: staff }));

    it("starts once, even for a double click, with dates from the start date", async () => {
        await steps();
        await db.update(employees).set({ startDate: "2090-01-10" }).where(eq(employees.id, staff));
        as(boss);
        expect((await start()).error).toBeTruthy();
        as(hr);
        expect((await Promise.all([start(), start()])).filter((r) => r.ok)).toHaveLength(1);
        expect([(await task("Laptop")).dueDate, (await task("Photo ID")).dueDate]).toEqual(["2090-01-09", "2090-01-13"]);
        await updatePerson({}, form({ id: staff, firstName: "S", lastName: "T", email: "staff@x.test", jobTitle: "Job", employmentType: "full_time", startDate: "2090-02-10", managerId: boss }));
        expect((await task("Laptop")).dueDate).toBe("2090-02-09");
    });
    it("is never late on the day it begins", async () => {
        await steps();
        as(hr);
        await start();
        expect((await task("Laptop")).dueDate >= new Date().toISOString().slice(0, 10)).toBe(true);
    });
    it("lets only the right people finish steps, and saves the file", async () => {
        await steps();
        as(hr);
        await start();
        const laptop = await task("Laptop"), photo = await task("Photo ID");
        const finish = (id: string, file?: File) => { const data = form({ id }); if (file) data.append("file", file); return finishTask({}, data); };
        as(staff);
        expect((await finish(laptop.id)).error).toBeTruthy();
        expect((await finish(photo.id)).error).toBe("Choose a file.");
        expect(await finish(photo.id, new File(["%PDF-1.7"], "id.pdf"))).toEqual({ ok: "Step done" });
        expect((await finish(photo.id, new File(["%PDF-1.7"], "id.pdf"))).error).toContain("already done");
        expect((await db.select().from(documents)).map((d) => d.employeeId)).toEqual([staff]);
        as(boss);
        expect((await finish(photo.id)).error).toContain("can't finish");
        expect(await finish(laptop.id)).toEqual({ ok: "Step done" });
        expect(await reopenTask({}, form({ id: laptop.id }))).toEqual({ ok: "Step reopened" });
        expect((await task("Laptop")).doneAt).toBeNull();
    });
    it("never asks managers for personal files, and only HR edits steps", async () => {
        as(hr);
        expect((await saveStep({}, form({ title: "X", owner: "manager", dueDays: "1", needsFile: "on" }))).error).toContain("Managers");
        expect(await saveStep({}, form({ title: "X", owner: "hr", dueDays: "-2" }))).toEqual({ ok: "Step saved" });
        expect(await addTask({}, form({ employeeId: staff, title: "Badge", owner: "hr", dueDate: "2090-01-01" }))).toEqual({ ok: "Step added" });
        as(boss);
        expect((await saveStep({}, form({ title: "X", owner: "hr", dueDays: "1" }))).error).toBeTruthy();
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

describe("under pressure", () => {
    const range = { from: "2026-03-01", to: "2026-03-31" };
    const exportCsv = async () => (await exportTime(new Request(`http://localhost/attendance/export?from=${range.from}&to=${range.to}`))).text();

    it("exports everyone in name order, by company days", async () => {
        as(hr);
        await db.insert(employees).values(Array.from({ length: 23 }, (_, i) => ({ firstName: `P${String(i).padStart(2, "0")}`, lastName: "T", email: `p${i}@x.test`, jobTitle: "Job", startDate: "2026-01-01" })));
        const people = await db.select().from(employees);
        const at = (iso: string) => people.map(({ id }) => ({ employeeId: id, startedAt: new Date(iso), endedAt: new Date(Date.parse(iso) + 3_600_000) }));
        // 1 March 00:30 and 31 March 23:00 in Kolkata, then just outside on both sides.
        await db.insert(timeEntries).values([...at("2026-02-28T19:00:00Z"), ...at("2026-03-31T17:30:00Z"), ...at("2026-02-28T18:00:00Z"), ...at("2026-03-31T18:45:00Z")]);
        const lines = (await exportCsv()).trim().split("\r\n");
        expect(lines).toHaveLength(1 + people.length * 2);
        const names = lines.slice(1).map((line) => line.split(",")[0]);
        expect(names).toEqual([...names].sort());
        expect(lines.at(-1)).toContain('"2026-03-31","Work","23:00","00:00","1.00"');
    });
    it("never lets simultaneous manager changes form a loop", async () => {
        as(admin);
        const change = (id: string, name: string, managerId: string) => updatePerson({}, form({ id, firstName: name, lastName: "T", email: `${name}@x.test`, jobTitle: "Job", employmentType: "full_time", startDate: "2026-01-01", managerId }));
        // staff already reports to boss. Together these two would close the circle hr > staff > boss > hr.
        for (let round = 0; round < 10; round++) {
            await db.update(employees).set({ managerId: null }).where(sql`id in (${hr}, ${boss})`);
            const results = await Promise.all([change(hr, "hr", staff), change(boss, "boss", hr)]);
            expect(results.filter((r) => r.ok)).toHaveLength(1);
        }
    });
    it("drops characters the database can't store", async () => {
        as(staff);
        expect(await updateDetails({}, form({ id: staff, phone: "12\u00003", address: "\u0000" }))).toEqual({ ok: "Changes saved" });
        expect((await db.select().from(employees).where(eq(employees.id, staff)))[0]).toMatchObject({ phone: "123", address: null });
    });
});
