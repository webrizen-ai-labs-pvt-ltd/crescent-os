import { and, eq, sql } from "drizzle-orm";
import { createServer } from "node:net";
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
import { addNote, removeNote, saveMeeting, skipMeeting, stopMeeting } from "@/actions/meetings";
import { GET as calendar } from "@/app/(app)/meetings/[id]/calendar/route";
import { meetingFor } from "@/lib/meetings";
import { requireViewer } from "@/lib/session";
import { removeMail, saveMail } from "@/actions/settings";
import { findMail } from "@/lib/mail";
import { markAsLeft, updateDetails, updatePerson } from "@/actions/people";
import { carryOver, moveTask, removeTask as removeWork, saveResponsibilities, saveTask } from "@/actions/work";
import { db } from "@/db";
import { runMigrations } from "@/db/migrate";
import { auditLog, company, documentFiles, documents, employees, holidays, leaveRequests, leaveTypes, mailSettings, meetingNotes, meetings, onboardingSteps, onboardingTasks, tasks, timeEntries, user } from "@/db/schema";
import { addDays, todayIn, weekStart } from "@/lib/dates";
import { lock } from "@/lib/secret";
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
    await db.execute(sql`truncate company, mail_settings, employees, departments, leave_types, holidays, documents, onboarding_steps, "user", audit_log, rate_limit cascade`);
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

describe("work", () => {
    const today = todayIn("Asia/Kolkata"), monday = weekStart(today);
    const give = (to: string, extra: Record<string, string> = {}) => saveTask({}, form({ employeeId: to, title: "Demo", deliverable: "It runs", dueDate: today, project: "", link: "", ...extra }));
    const all = () => db.select().from(tasks);
    const no = { error: expect.any(String) };

    it("follows who may give work, and changes with the setting", async () => {
        const tries = async () => { const out: boolean[] = []; for (const id of [hr, boss, staff]) { as(id); out.push(Boolean((await give(id === staff ? boss : staff)).ok)); } return out; };
        expect(await tries()).toEqual([true, true, false]);
        await db.update(company).set({ taskAssigners: "hr" });
        expect(await tries()).toEqual([true, false, false]);
        await db.update(company).set({ taskAssigners: "everyone" });
        expect(await tries()).toEqual([true, true, true]);
        await db.update(company).set({ taskAssigners: "hr" });
        await db.update(employees).set({ canAssign: true }).where(eq(employees.id, staff));
        expect(await tries()).toEqual([true, false, true]);
    });
    it("needs a clear result for work given to others, a real date and a safe link", async () => {
        as(boss);
        expect(await give(staff, { deliverable: " " })).toEqual({ error: expect.stringContaining("should deliver") });
        expect(await give(staff, { dueDate: "2026-02-30" })).toEqual(no);
        expect(await give(staff, { link: "javascript:alert(1)" })).toEqual(no);
        expect(await give(boss, { deliverable: "" })).toEqual({ ok: "Task added" });
    });
    it("lets people report progress on given work, but not rewrite it", async () => {
        as(boss);
        await give(staff);
        const [{ id }] = await all();
        const change = { id, title: "Less", deliverable: "Less", dueDate: today, project: "", link: "" };
        as(staff);
        expect(await saveTask({}, form(change))).toEqual(no);
        expect(await removeWork({}, form({ id }))).toEqual(no);
        expect(await moveTask({}, form({ id, status: "stuck" }))).toEqual({ error: expect.stringContaining("in the way") });
        expect((await moveTask({}, form({ id, status: "stuck", reason: "No access" }))).ok).toBeTruthy();
        expect((await moveTask({}, form({ id, status: "done" }))).ok).toBeTruthy();
        expect((await all())[0]).toMatchObject({ status: "done", stuckReason: null, doneAt: expect.any(Date) });
        as(boss);
        expect(await saveTask({}, form(change))).toEqual({ ok: "Task saved" });
        expect((await all())[0]).toMatchObject({ title: "Less", employeeId: staff, createdBy: boss });
    });
    it("treats a project written differently as the same one", async () => {
        as(boss);
        await give(staff, { project: "Website" });
        await give(staff, { project: "website " });
        expect((await all()).map(({ project }) => project)).toEqual(["Website", "Website"]);
    });
    it("moves late work into this week, never into the past", async () => {
        as(boss);
        await give(staff, { dueDate: addDays(monday, -7) });
        await give(staff, { dueDate: addDays(monday, -1) });
        as(staff);
        expect(await carryOver({}, form({ employeeId: staff }))).toEqual(no);
        as(boss);
        expect(await carryOver({}, form({ employeeId: staff }))).toEqual({ ok: "Moved 2 tasks to this week" });
        for (const { dueDate } of await all()) expect(dueDate >= today && dueDate <= addDays(monday, 6)).toBe(true);
    });
    it("hands unfinished work to the manager when someone leaves", async () => {
        as(boss);
        await give(staff);
        await give(staff, { title: "Finished" });
        const done = (await all()).find(({ title }) => title === "Finished")!;
        await moveTask({}, form({ id: done.id, status: "done" }));
        as(admin);
        await markAsLeft({}, form({ id: staff, endDate: "2026-12-30" }));
        expect(Object.fromEntries((await all()).map((task) => [task.title, task.employeeId]))).toEqual({ Demo: boss, Finished: staff });
        expect(await give(staff)).toEqual(no);
    });
    it("lets only planners write responsibilities, and only admins hand out the right to give work", async () => {
        as(staff);
        expect(await saveResponsibilities({}, form({ id: staff, responsibilities: "Everything" }))).toEqual(no);
        as(boss);
        expect(await saveResponsibilities({}, form({ id: staff, responsibilities: "Payroll" }))).toEqual({ ok: "Responsibilities saved" });
        const job = { id: staff, firstName: "staff", lastName: "T", email: "staff@x.test", jobTitle: "Job", employmentType: "full_time", startDate: "2026-01-01", canAssign: "on" };
        const right = async () => (await db.select().from(employees).where(eq(employees.id, staff)))[0].canAssign;
        as(hr);
        await updatePerson({}, form(job));
        expect(await right()).toBe(false);
        as(admin);
        await updatePerson({}, form(job));
        expect(await right()).toBe(true);
        as(hr);
        await updatePerson({}, form({ ...job, canAssign: "" }));
        expect(await right()).toBe(true);
    });
});

describe("meetings", () => {
    const today = todayIn("Asia/Kolkata");
    const plan = (extra: Record<string, string> = {}, people: string[] = []) => {
        const data = form({ title: "Weekly review", audience: "team", repeats: "weekly", startDate: today, time: "16:00", minutes: "45", showWork: "on", link: "", ...extra });
        for (const id of people) data.append("peopleIds", id);
        return saveMeeting({}, data);
    };
    const only = async () => (await db.select().from(meetings))[0];
    const inIt = async () => { const { id } = await only(); const out: string[] = []; for (const [name, who] of Object.entries({ admin, hr, boss, staff })) { as(who); if (await meetingFor(await requireViewer(), id)) out.push(name); } return out; };
    const no = { error: expect.any(String) };

    it("follows who may invite whom", async () => {
        as(staff);
        expect(await plan()).toEqual(no);
        as(boss);
        expect(await plan({ audience: "everyone" })).toEqual(no);
        expect(await plan({ audience: "people" }, [hr])).toEqual(no);
        expect((await plan({ audience: "people" }, [staff])).ok).toBeTruthy();
        as(hr);
        expect(await plan()).toEqual(no);
        expect((await plan({ audience: "everyone" })).ok).toBeTruthy();
        await db.update(company).set({ taskAssigners: "everyone" });
        as(staff);
        expect((await plan({ audience: "people" }, [admin])).ok).toBeTruthy();
    });
    it("checks dates, times and links", async () => {
        as(boss);
        for (const wrong of <Record<string, string>[]>[{ startDate: addDays(today, -1) }, { time: "25:00" }, { minutes: "0" }, { repeats: "hourly" }, { link: "javascript:alert(1)" }, { title: " " }, { audience: "people" }]) expect(await plan(wrong)).toEqual(no);
    });
    it("is closed to everyone else, HR and admins included, and follows the team", async () => {
        as(boss);
        await plan();
        expect(await inIt()).toEqual(["boss", "staff"]);
        await db.update(employees).set({ managerId: boss }).where(eq(employees.id, hr));
        expect(await inIt()).toEqual(["hr", "boss", "staff"]);
        const { id } = await only();
        as(admin);
        for (const attempt of [addNote({}, form({ id, date: today, kind: "note", text: "x" })), skipMeeting({}, form({ id, date: today })), stopMeeting({}, form({ id })), plan({ id })]) expect(await attempt).toEqual(no);
        expect((await calendar(new Request("http://x"), { params: Promise.resolve({ id }) })).status).toBe(404);
    });
    it("lets everyone in it write, and only the author or organiser remove", async () => {
        as(boss);
        await plan();
        const { id } = await only();
        const write = (kind: string, date = today) => addNote({}, form({ id, date, kind, text: "Hello" }));
        expect(await write("note")).toEqual({ ok: "Note added" });
        as(staff);
        expect(await write("topic")).toEqual({ ok: "Topic added" });
        expect(await write("topic", addDays(today, 1))).toEqual(no);
        const [bosses, own] = await db.select().from(meetingNotes).orderBy(meetingNotes.createdAt);
        expect(await removeNote({}, form({ id: bosses.id }))).toEqual(no);
        expect(await plan({ id })).toEqual(no);
        as(boss);
        expect(await removeNote({}, form({ id: own.id }))).toEqual({ ok: "Removed" });
    });
    it("turns action points into tasks, only from inside the meeting", async () => {
        as(boss);
        await plan();
        const { id } = await only();
        const point = (employeeId: string, date = today) => saveTask({}, form({ employeeId, title: "Fix it", deliverable: "Fixed", dueDate: addDays(today, 7), project: "", link: "", meetingId: id, meetingDate: date }));
        expect((await point(staff)).ok).toBeTruthy();
        expect(await point(staff, addDays(today, 3))).toEqual(no);
        as(hr);
        expect(await point(staff)).toEqual(no);
        expect(await db.select().from(tasks)).toMatchObject([{ meetingId: id, meetingDate: today, employeeId: staff }]);
    });
    it("calls off one date, puts it back, and stops for good", async () => {
        as(boss);
        await plan({ startDate: addDays(today, 1) });
        const { id } = await only();
        const skip = (date: string) => skipMeeting({}, form({ id, date }));
        expect(await skip(addDays(today, 2))).toEqual(no);
        expect(await skip(addDays(today, 1))).toEqual({ ok: "Called off" });
        expect((await only()).skipped).toEqual([addDays(today, 1)]);
        const file = await (await calendar(new Request("http://x"), { params: Promise.resolve({ id }) })).text();
        expect(file).toContain("RRULE:FREQ=WEEKLY\r\n");
        expect(file).toContain(`EXDATE;TZID=Asia/Kolkata:${addDays(today, 1).replaceAll("-", "")}T160000`);
        expect(await skip(addDays(today, 1))).toEqual({ ok: "Back on" });
        expect(await stopMeeting({}, form({ id }))).toEqual({ ok: "Meeting stopped" });
        expect(await stopMeeting({}, form({ id }))).toEqual(no);
    });
    it("keeps the original pattern when only the name changes", async () => {
        as(boss);
        await plan();
        const { id } = await only();
        const start = addDays(today, -21);
        await db.update(meetings).set({ startDate: start }).where(eq(meetings.id, id));
        expect(await plan({ id, title: "Renamed" })).toEqual({ ok: "Meeting saved" });
        expect(await only()).toMatchObject({ title: "Renamed", startDate: start });
        await plan({ id, startDate: addDays(today, 2) });
        expect((await only()).startDate).toBe(addDays(today, 2));
    });
    it("goes to the manager when the organiser leaves", async () => {
        await db.update(employees).set({ managerId: hr }).where(eq(employees.id, boss));
        as(boss);
        await plan();
        as(admin);
        await markAsLeft({}, form({ id: boss, endDate: today }));
        expect((await only()).organiserId).toBe(hr);
        expect(await inIt()).toEqual(["hr", "staff"]);
    });
});

describe("email inside the app", () => {
    // Just enough of a mail server to say yes, no, or nothing at all.
    const server = async (run: (port: string, inbox: string[]) => Promise<void>, refuse?: "login" | "sender") => {
        const inbox: string[] = [];
        const smtp = createServer((socket) => {
            let data = false;
            socket.on("error", () => {});
            socket.write("220 test\r\n");
            socket.on("data", (bytes) => {
                const text = bytes.toString();
                if (data) { inbox.push(text); if (text.includes("\r\n.\r\n")) { data = false; socket.write("250 ok\r\n"); } return; }
                if (/^EHLO/.test(text)) socket.write("250-test\r\n250 AUTH PLAIN LOGIN\r\n");
                else if (/^AUTH/.test(text)) socket.write(refuse === "login" ? "535 no\r\n" : "235 ok\r\n");
                else if (/^MAIL FROM/.test(text)) socket.write(refuse === "sender" ? "553 not yours\r\n" : "250 ok\r\n");
                else if (/^DATA/.test(text)) { data = true; socket.write("354 go\r\n"); }
                else if (/^STARTTLS/.test(text)) socket.write("502 no\r\n");
                else if (/^QUIT/.test(text)) socket.end("221 bye\r\n");
                else socket.write("250 ok\r\n");
            });
        });
        // The form only allows real mail ports, so the test server has to use one of them.
        await new Promise<void>((done, fail) => smtp.once("error", fail).listen(2525, "127.0.0.1", done));
        try {
            await run("2525", inbox);
        } finally {
            await new Promise((done) => smtp.close(done));
        }
    };
    const fields = { provider: "other", host: "127.0.0.1", port: "2525", username: "", password: "", sender: "hr@x.test" };
    const no = { error: expect.any(String) };

    it("sends a test, then saves", async () => {
        await server(async (_, inbox) => {
            as(admin);
            expect(await saveMail({}, form(fields))).toEqual({ ok: expect.stringContaining("connected") });
            expect(inbox.join("")).toContain("admin@x.test");
            expect((await findMail()).source).toBe("app");
            expect(await removeMail()).toEqual({ ok: "Email disconnected" });
            expect((await findMail()).source).toBe("none");
        });
    });
    it("saves nothing when the test fails", async () => {
        as(admin);
        expect(await saveMail({}, form(fields))).toEqual({ error: expect.stringContaining("didn't answer") });
        await server(async () => { expect(await saveMail({}, form(fields))).toEqual({ error: expect.stringContaining("send from this address") }); }, "sender");
        expect(await db.select().from(mailSettings)).toEqual([]);
    });
    it("never sends a password over an open connection", async () => {
        await server(async (_, inbox) => {
            as(admin);
            expect(await saveMail({}, form({ ...fields, username: "me", password: "secret" }))).toEqual({ error: expect.stringContaining("secure connection") });
            expect(inbox).toEqual([]);
        });
    });
    it("checks what was typed, and only listens to admins", async () => {
        as(admin);
        for (const wrong of <Record<string, string>[]>[{ host: "" }, { host: "a b" }, { host: "http://x" }, { port: "22" }, { username: "me" }, { sender: "nope" }, { sender: "a@x.test\r\nBcc: b@x.test" }, { provider: "google" }, { provider: "resend" }]) expect(await saveMail({}, form({ ...fields, ...wrong }))).toEqual(no);
        as(hr);
        await expect(saveMail({}, form(fields)).then((result) => result.ok)).resolves.toBeUndefined();
    });
    it("keeps the password unreadable, also for someone with a copy of the database", async () => {
        await db.insert(mailSettings).values({ host: "h", port: 465, username: "me", password: lock("hunter22"), sender: "hr@x.test" });
        expect(JSON.stringify(await db.select().from(mailSettings))).not.toContain("hunter22");
        expect(await findMail()).toMatchObject({ source: "app", server: { password: "hunter22" } });
        await db.update(mailSettings).set({ password: lock("hunter22", { SETUP_TOKEN: "the code before it changed" }) });
        expect(await findMail()).toEqual({ source: "locked", server: null });
    });
});

describe("many people at once", () => {
    const today = todayIn("Asia/Kolkata");
    const work = (extra: Record<string, string> = {}) => saveTask({}, form({ employeeId: staff, title: "Demo", deliverable: "It runs", dueDate: today, project: "", link: "", ...extra }));
    const review = async () => {
        as(boss);
        const saved = await saveMeeting({}, form({ title: "Review", audience: "team", repeats: "weekly", startDate: today, time: "16:00", minutes: "45", showWork: "on", link: "" }));
        expect(saved.ok).toBeTruthy();
        return (await db.select().from(meetings))[0].id;
    };
    const times = <T>(count: number, run: (index: number) => Promise<T>) => Promise.all(Array.from({ length: count }, (_, index) => run(index)));

    it("saves every action point when more people write than there are database connections", async () => {
        const id = await review();
        const results = await times(40, (index) => work({ title: `Point ${index}`, meetingId: id, meetingDate: today }));
        expect(results.filter(({ ok }) => ok)).toHaveLength(40);
        expect(await db.$count(tasks, eq(tasks.meetingId, id))).toBe(40);
    });
    it("keeps one spelling of a new project", async () => {
        as(boss);
        await times(12, (index) => work({ project: index % 2 ? "Website" : "website" }));
        expect(new Set((await db.select().from(tasks)).map(({ project }) => project)).size).toBe(1);
    });
    it("loses no called-off date, note or change", async () => {
        const id = await review();
        const weeks = Array.from({ length: 12 }, (_, index) => addDays(today, 7 * (index + 1)));
        const results = await Promise.all([
            ...weeks.map((date) => skipMeeting({}, form({ id, date }))),
            ...weeks.map((date) => addNote({}, form({ id, date, kind: "topic", text: `For ${date}` }))),
            times(6, (index) => saveMeeting({}, form({ id, title: `Review ${index}`, audience: "people", repeats: "weekly", startDate: today, time: "16:00", minutes: "45", link: "", peopleIds: staff }))),
        ]);
        expect(results.flat().filter(({ error }) => error)).toEqual([]);
        expect((await db.select().from(meetings))[0].skipped.toSorted()).toEqual(weeks);
        expect(await db.$count(meetingNotes)).toBe(12);
    });
    it("moves a task once, whatever people press together", async () => {
        as(boss);
        await work();
        const [{ id }] = await db.select().from(tasks);
        await Promise.all([...["doing", "done", "todo", "doing", "done"].map((status) => moveTask({}, form({ id, status }))), removeWork({}, form({ id })), moveTask({}, form({ id, status: "done" }))]);
        expect(await db.select().from(tasks)).toEqual([]);
    });
});

describe("very long and unusual text", () => {
    const today = todayIn("Asia/Kolkata");
    const odd = "👩‍👩‍👧‍👦 مرحبا 你好 <script>alert(1)</script> '); drop table tasks; -- \\ ; , \u202e\u0000";
    it("is kept exactly, or refused, but never cut off or half saved", async () => {
        as(boss);
        const give = (title: string, deliverable = "x") => saveTask({}, form({ employeeId: staff, title, deliverable, dueDate: today, project: "", link: "" }));
        expect(await give(odd)).toEqual({ ok: expect.any(String) });
        expect((await db.select().from(tasks))[0].title).toBe(odd.replace("\u0000", ""));
        expect(await give("x".repeat(160), "y".repeat(500))).toEqual({ ok: expect.any(String) });
        expect(await give("x".repeat(161))).toEqual({ error: expect.stringContaining("160") });
        expect(await give("x", "y".repeat(1_000_000))).toEqual({ error: expect.stringContaining("500") });
        expect(await db.$count(tasks)).toBe(2);
    });
    it("makes a calendar file that other apps can read", async () => {
        as(boss);
        await saveMeeting({}, form({ title: `Review\r\nATTENDEE:evil@x.test ${"é".repeat(40)}`, audience: "team", repeats: "weekly", startDate: today, time: "16:00", minutes: "45", link: "https://x.test/a;b,c" }));
        const [{ id }] = await db.select().from(meetings);
        const text = await (await calendar(new Request("http://x"), { params: Promise.resolve({ id }) })).text();
        const lines = text.split("\r\n");
        expect(lines.every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
        expect(lines.some((line) => line.startsWith("ATTENDEE"))).toBe(false);
        expect(text.replaceAll("\r\n ", "")).toContain(`SUMMARY:Review\\nATTENDEE:evil@x.test ${"é".repeat(40)}`);
    });
});

describe("stopped meetings in calendar apps", () => {
    // 16:00 in Los Angeles is already tomorrow in UTC, and 09:00 in Auckland is still yesterday.
    it.each([["America/Los_Angeles", "16:00", "20270116T000000Z"], ["Pacific/Auckland", "09:00", "20270114T200000Z"], ["Europe/London", "16:00", "20270115T160000Z"]])("end after the last one in %s", async (timezone, time, until) => {
        await db.update(company).set({ timezone });
        const [{ id }] = await db.insert(meetings).values({ title: "Review", organiserId: boss, audience: "team", startDate: "2027-01-01", time, minutes: 30, repeats: "weekly", endDate: "2027-01-15" }).returning();
        as(boss);
        expect(await (await calendar(new Request("http://x"), { params: Promise.resolve({ id }) })).text()).toContain(`UNTIL=${until}`);
    });
});
