import { authSecret, lock, unlock } from "@/lib/secret";
import { fallsOn, lastBefore, nextOn, repeatRule, repeatText, type Schedule } from "@/lib/schedule";
import { describe, expect, it } from "vitest";
import { csvRows } from "@/lib/csv";
import { momentOf, addDays, countWorkingDays, formatDuration, isDate, isTimezone, lastWorkday, todayIn, weekStart } from "@/lib/dates";
import { detectType, downloadHeader, safeFileName } from "@/lib/files";
import { canAssignTo, canChangeTask, canDoTask, canEditPerson, canPlanFor, canRemoveDocument, canSeeDocument, canSeePrivate, canSeeTasks, canSeeWork, canSignOff, isTaskFor, type Viewer } from "@/lib/permissions";
import { databaseUrl, directDatabaseUrl } from "@/db/url";
import { findAppUrl, findIpHeader, settingsProblems } from "@/lib/env";

describe("dates", () => {
    it("rejects dates that don't exist", () => {
        expect(isDate("2026-02-28")).toBe(true);
        expect(isDate("2026-02-30")).toBe(false);
        expect(isDate("2026-2-3")).toBe(false);
        expect(isDate(null)).toBe(false);
        expect(isDate("0026-12-01")).toBe(false);
        expect(isDate("9999-12-31")).toBe(false);
    });
    it("knows a time zone by either of its names, and refuses offsets", () => {
        for (const zone of ["Asia/Kolkata", "Asia/Calcutta", "UTC", "America/Port-au-Prince", "America/Argentina/Buenos_Aires"]) expect(isTimezone(zone)).toBe(true);
        for (const zone of ["", "Mars/Base", "+05:30", "x'; drop table company"]) expect(isTimezone(zone)).toBe(false);
        for (const zone of Intl.supportedValuesOf("timeZone")) expect(isTimezone(zone)).toBe(true);
    });
    it("counts working days without weekends and holidays", () => {
        const week = [1, 2, 3, 4, 5];
        expect(countWorkingDays("2026-12-21", "2026-12-27", week, [])).toBe(5);
        expect(countWorkingDays("2026-12-21", "2026-12-27", week, ["2026-12-25", "2026-12-26"])).toBe(4);
        expect(countWorkingDays("2026-12-26", "2026-12-27", week, [])).toBe(0);
        expect(countWorkingDays("2026-12-25", "2026-12-27", [0, 1, 2, 3, 4], [])).toBe(1);
    });
    it("finds Monday, including from a Sunday and across a year", () => {
        expect(weekStart("2026-12-27")).toBe("2026-12-21");
        expect(weekStart("2026-12-21")).toBe("2026-12-21");
        expect(weekStart("2027-01-01")).toBe("2026-12-28");
        expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    });
    it("uses the company time zone for today", () => {
        const now = new Date("2026-12-23T20:00:00Z");
        expect(todayIn("Asia/Kolkata", now)).toBe("2026-12-24");
        expect(todayIn("America/New_York", now)).toBe("2026-12-23");
    });
    it("formats durations", () => expect(formatDuration(3 * 3600 + 5 * 60 + 59)).toBe("3h 05m"));
});

describe("permissions", () => {
    const viewer = (id: string, role: Viewer["role"], reports: string[] = []) => ({ id, role, reports: new Set(reports) }) as unknown as Viewer;
    const admin = viewer("a", "admin"), hr = viewer("h", "hr"), boss = viewer("m", "employee", ["e"]), staff = viewer("e", "employee");
    const target = (v: Viewer) => ({ id: v.id, role: v.role });

    it("keeps personal details from managers and colleagues", () => {
        expect([admin, hr, boss, staff].map((v) => canSeePrivate(v, target(staff)))).toEqual([true, true, false, true]);
    });
    it("shows work only up the reporting line", () => {
        expect(canSeeWork(boss, "e")).toBe(true);
        expect(canSeeWork(staff, "m")).toBe(false);
    });
    it("stops HR from changing admins", () => {
        expect(canEditPerson(hr, target(admin))).toBe(false);
        expect(canEditPerson(hr, target(staff))).toBe(true);
        expect(canEditPerson(boss, target(staff))).toBe(false);
    });
    it("stops people signing off their own time and leave", () => {
        expect([hr, boss, staff].map((v) => canSignOff(v, v.id))).toEqual([false, false, false]);
        expect(canSignOff(admin, "a")).toBe(true);
        expect(canSignOff(boss, "e")).toBe(true);
        expect(canSignOff(boss, "h")).toBe(false);
    });
    it("keeps personal documents between the person and HR", () => {
        const see = (hrOnly: boolean, employeeId: string | null = "e") => [admin, hr, boss, staff].map((v) => canSeeDocument(v, { employeeId, hrOnly, uploadedBy: "h" }));
        expect(see(false)).toEqual([true, true, false, true]);
        expect(see(true)).toEqual([true, true, false, false]);
        expect(see(false, null)).toEqual([true, true, true, true]);
        expect(canSeeDocument(hr, { employeeId: "h", hrOnly: true, uploadedBy: "a" })).toBe(false);
    });
    it("lets people delete only what they added themselves", () => {
        const remove = (v: Viewer, uploadedBy: string, about: Viewer | null = staff) => canRemoveDocument(v, { employeeId: about?.id ?? null, hrOnly: false, uploadedBy }, about && target(about));
        expect([remove(staff, "e"), remove(staff, "h"), remove(hr, "e"), remove(boss, "m")]).toEqual([true, false, true, false]);
        expect([remove(hr, "a", hr), remove(hr, "h", admin)]).toEqual([false, false]);
        expect([remove(staff, "e", null), remove(hr, "a", null)]).toEqual([false, true]);
    });
    it("gives each onboarding step to the right person", () => {
        const person = { ...target(staff), managerId: "m" as string | null };
        const mine = (owner: "person" | "manager" | "hr", who = person) => [hr, boss, staff].map((v) => isTaskFor(v, { owner }, who));
        expect(mine("person")).toEqual([false, false, true]);
        expect(mine("manager")).toEqual([false, true, false]);
        expect(mine("manager", { ...person, managerId: null })).toEqual([true, false, false]);
        expect(mine("hr")).toEqual([true, false, false]);
        expect([hr, boss, staff].map((v) => canDoTask(v, { owner: "manager" }, person))).toEqual([true, true, false]);
    });
});

it("makes CSV safe for spreadsheets", () => {
    expect(csvRows([["=1+1", 'say "hi"', "a,b"]])).toBe('"\'=1+1","say ""hi""","a,b"\r\n');
});

describe("hosting settings", () => {
    const vercel = { VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "acme.vercel.app", AUTH_SECRET: "x".repeat(32), SETUP_TOKEN: "y".repeat(16) };

    it("finds the address by itself on Vercel, and lets APP_URL win", () => {
        expect(findAppUrl(vercel).origin).toBe("https://acme.vercel.app");
        expect(findAppUrl({ ...vercel, APP_URL: "hr.acme.com" }).origin).toBe("https://hr.acme.com");
        expect(findAppUrl({ ...vercel, APP_URL: "https://hr.acme.com", VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "acme-git-x.vercel.app" }).origin).toBe("https://acme-git-x.vercel.app");
    });
    it("only trusts a visitor address header it knows is safe", () => {
        expect(findIpHeader({})).toBeUndefined();
        expect(findIpHeader(vercel)).toBe("x-vercel-forwarded-for");
    });
    it("reads Neon and Supabase addresses", () => {
        expect(databaseUrl({ DATABASE_URL: "postgresql://u:p%40@h-pooler.neon.tech/db?sslmode=require&channel_binding=require" })).toBe("postgresql://u:p%40@h-pooler.neon.tech/db?sslmode=require&channel_binding=require");
        expect(databaseUrl({ POSTGRES_URL: "postgres://u:p@pool.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x&pgbouncer=true" })).toBe("postgres://u:p@pool.supabase.com:6543/postgres?sslmode=require");
        expect(directDatabaseUrl({ DATABASE_URL_UNPOOLED: "postgres://u:p@h/db" })).toBe("postgres://u:p@h/db");
        expect(directDatabaseUrl({ DATABASE_URL: "postgres://u:p@h/db" })).toBeUndefined();
    });
    it("explains what is missing", () => {
        expect(settingsProblems(vercel)).toEqual([expect.stringContaining("Storage tab")]);
        expect(settingsProblems({ ...vercel, DATABASE_URL: "postgres://u:p@h/db" })).toEqual([]);
        expect(settingsProblems({})).toHaveLength(3);
        expect(settingsProblems({ ...vercel, DATABASE_URL: "postgres://u:p#/w@h/db" })).toEqual([expect.stringContaining("isn't a valid address")]);
        expect(settingsProblems({ ...vercel, DATABASE_URL: " postgres://u:p@h/db ", AUTH_SECRET: undefined })).toEqual([]);
        expect(settingsProblems({ ...vercel, DATABASE_URL: "postgres://u:p@h/db", AUTH_SECRET: "short" })).toHaveLength(1);
    });
});

describe("files", () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    it("trusts the content, not the name", () => {
        expect(detectType(bytes("%PDF-1.7"), "a.exe")).toBe("application/pdf");
        expect(detectType(bytes("<html><script>"), "contract.pdf")).toBeNull();
        expect(detectType(bytes("PK\x03\x04"), "a.zip")).toBeNull();
        expect(detectType(bytes("PK\x03\x04"), "a.docx")).toContain("wordprocessingml");
        expect(detectType(new Uint8Array(), "a.pdf")).toBeNull();
    });
    it("keeps file names from breaking the download header", () => {
        const header = downloadHeader('अनुबंध "a"\r\nX: 1.pdf');
        expect(header).not.toMatch(/[\r\n]/);
        expect(() => new Headers({ "Content-Disposition": header })).not.toThrow();
        expect(decodeURIComponent(header.split("UTF-8''")[1])).toContain("अनुबंध");
        expect(() => downloadHeader("bad\ud800.pdf")).not.toThrow();
    });
});

describe("downloaded file names", () => {
    it("always end in what the file really is", () => {
        expect(safeFileName("report.html", "application/pdf")).toBe("report.html.pdf");
        expect(safeFileName("photo.JPEG", "image/jpeg")).toBe("photo.JPEG");
        expect(safeFileName("", "image/png")).toBe("document.png");
        expect(safeFileName(`${"x".repeat(3000)}.pdf`, "application/pdf")).toHaveLength(200);
        expect(safeFileName(`${"x".repeat(3000)}.exe`, "application/pdf")).toMatch(/^x+\.pdf$/);
    });
    it("can't hide their ending with reversed text", () => expect(safeFileName("\u202efdp.exe", "application/pdf")).toBe("fdp.exe.pdf"));
});

describe("who can give work", () => {
    const viewer = (id: string, role: Viewer["role"], reports: string[] = [], canAssign = false) => ({ id, role, canAssign, reports: new Set(reports) }) as unknown as Viewer;
    const people = { admin: viewer("a", "admin"), hr: viewer("h", "hr"), boss: viewer("m", "employee", ["e"]), lead: viewer("l", "employee", [], true), peer: viewer("p", "employee") };
    const who = (check: (v: Viewer) => boolean) => Object.entries(people).filter(([, v]) => check(v)).map(([name]) => name);
    const rules = { hr: { taskAssigners: "hr" }, managers: { taskAssigners: "managers" }, everyone: { taskAssigners: "everyone" } } as const;

    it("follows the company setting, and always allows HR and people with extra rights", () => {
        expect(who((v) => canAssignTo(v, "e", rules.hr))).toEqual(["admin", "hr", "lead"]);
        expect(who((v) => canAssignTo(v, "e", rules.managers))).toEqual(["admin", "hr", "boss", "lead"]);
        expect(who((v) => canAssignTo(v, "e", rules.everyone))).toEqual(["admin", "hr", "boss", "lead", "peer"]);
        expect(canAssignTo(people.peer, "p", rules.hr)).toBe(true);
    });
    it("shows work to whoever can plan it, and always to managers", () => {
        expect(who((v) => canSeeTasks(v, "e", rules.hr))).toEqual(["admin", "hr", "boss", "lead"]);
        expect(who((v) => canSeeTasks(v, "e", rules.managers))).toEqual(["admin", "hr", "boss", "lead"]);
    });
    it("doesn't let people rewrite work they were given, or colleagues touch each other's", () => {
        const given = { employeeId: "e", createdBy: "m" }, peers = { employeeId: "e", createdBy: "p" };
        expect(canChangeTask(viewer("e", "employee"), given, rules.everyone)).toBe(false);
        expect(canChangeTask(viewer("e", "employee"), { employeeId: "e", createdBy: "e" }, rules.hr)).toBe(true);
        expect(who((v) => canChangeTask(v, given, rules.everyone))).toEqual(["admin", "hr", "boss", "lead"]);
        expect(canChangeTask(people.peer, peers, rules.everyone)).toBe(true);
        expect(canChangeTask(people.peer, peers, rules.managers)).toBe(false);
        expect(canPlanFor(people.hr, "h", rules.managers)).toBe(false);
    });
    it("finds the last working day of a week", () => {
        expect(lastWorkday("2026-12-28", [1, 2, 3, 4, 5])).toBe("2027-01-01");
        expect(lastWorkday("2026-12-28", [0, 1, 2, 3, 4])).toBe("2027-01-03");
    });
});

describe("when meetings happen", () => {
    const work = [1, 2, 3, 4, 5];
    const plan = (startDate: string, repeats: Schedule["repeats"], extra: Partial<Schedule> = {}): Schedule => ({ startDate, repeats, endDate: null, skipped: [], ...extra });
    const run = (meeting: Schedule, count: number) => { const out: string[] = []; for (let at: string | null = nextOn(meeting, "2020-01-01", work); at && out.length < count; at = nextOn(meeting, addDays(at, 1), work)) out.push(at); return out; };

    it("repeats on the same day", () => {
        expect(run(plan("2027-01-01", "weekly"), 3)).toEqual(["2027-01-01", "2027-01-08", "2027-01-15"]);
        expect(run(plan("2027-01-01", "fortnightly"), 3)).toEqual(["2027-01-01", "2027-01-15", "2027-01-29"]);
        expect(run(plan("2027-01-01", "daily"), 3)).toEqual(["2027-01-01", "2027-01-04", "2027-01-05"]);
        expect(run(plan("2027-01-01", "once"), 3)).toEqual(["2027-01-01"]);
        expect(run(plan("2027-01-12", "monthly"), 3)).toEqual(["2027-01-12", "2027-02-09", "2027-03-09"]);
    });
    it("treats a fifth week as the last one, so no month is missed", () => {
        expect(run(plan("2027-01-29", "monthly"), 3)).toEqual(["2027-01-29", "2027-02-26", "2027-03-26"]);
        expect(repeatText(plan("2027-01-29", "monthly"))).toBe("The last Friday of each month");
        expect(repeatRule({ ...plan("2027-01-29", "monthly"), time: "16:00" }, work, "UTC")).toBe("FREQ=MONTHLY;BYDAY=-1FR");
    });
    it("leaves out skipped dates and stops at the end", () => {
        const meeting = plan("2027-01-01", "weekly", { skipped: ["2027-01-08"], endDate: "2027-01-15" });
        expect(run(meeting, 5)).toEqual(["2027-01-01", "2027-01-15"]);
        expect(lastBefore(meeting, "2027-06-01", work)).toBe("2027-01-15");
        expect(lastBefore(meeting, "2027-01-15", work)).toBe("2027-01-01");
        expect(lastBefore(meeting, "2027-01-01", work)).toBeNull();
        expect(fallsOn(meeting, "2027-01-22", work)).toBe(false);
    });
});

describe("keys", () => {
    const one = { SETUP_TOKEN: "a setup code that is long" }, two = { SETUP_TOKEN: "another setup code, also long" };
    it("comes from the setup code, unless an older installation has its own", () => {
        expect(authSecret(one)).toHaveLength(64);
        expect(authSecret(one)).toBe(authSecret({ ...one }));
        expect(authSecret(one)).not.toBe(authSecret(two));
        expect(authSecret(one)).not.toContain(one.SETUP_TOKEN);
        expect(authSecret({ ...one, AUTH_SECRET: "x".repeat(32) })).toBe("x".repeat(32));
    });
    it("locks passwords, and notices a wrong key or a changed value", () => {
        const locked = lock("pässword 123", one);
        expect(locked).not.toContain("123");
        expect(lock("pässword 123", one)).not.toBe(locked);
        expect(unlock(locked, one)).toBe("pässword 123");
        expect(unlock(locked, two)).toBeNull();
        expect(unlock(`${locked.slice(0, -4)}AAAA`, one)).toBeNull();
        expect(unlock("", one)).toBeNull();
    });
});

describe("when the clocks change", () => {
    it("finds the right moment before, after and on the day", () => {
        const at = (date: string, time: string, zone: string) => momentOf(date, time, zone).toISOString().slice(0, 16);
        expect(at("2027-03-27", "16:00", "Europe/London")).toBe("2027-03-27T16:00");
        expect(at("2027-03-28", "16:00", "Europe/London")).toBe("2027-03-28T15:00");
        expect(at("2027-10-31", "00:30", "Europe/London")).toBe("2027-10-30T23:30");
        expect(at("2027-10-31", "03:00", "Europe/London")).toBe("2027-10-31T03:00");
        expect(at("2027-03-14", "03:30", "America/New_York")).toBe("2027-03-14T07:30");
        expect(at("2027-01-01", "00:00", "Asia/Kolkata")).toBe("2026-12-31T18:30");
        expect(at("2027-04-04", "09:00", "Australia/Lord_Howe")).toBe("2027-04-03T22:30");
        // 02:30 doesn't exist on this day in New York, and any moment around it will do.
        expect(Math.abs(Date.parse(`${at("2027-03-14", "02:30", "America/New_York")}Z`) - Date.parse("2027-03-14T07:00Z"))).toBeLessThanOrEqual(3_600_000);
    });
});
