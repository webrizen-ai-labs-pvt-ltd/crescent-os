import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { employees, timeEntries } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { formatTime, isDate } from "@/lib/dates";
import { isHr } from "@/lib/permissions";
import { entrySeconds, localDay, workedSeconds } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export async function GET(request: Request) {
    await requireViewer(isHr);
    const { timezone } = await getCompany();
    const query = new URL(request.url).searchParams;
    const from = query.get("from");
    const to = query.get("to");
    if (!isDate(from) || !isDate(to) || to < from) return new Response("Choose a valid date range.", { status: 400 });
    const rows = await db.select({ person: employees, entry: timeEntries, day: localDay(timezone), seconds: entrySeconds, worked: workedSeconds }).from(timeEntries)
        .innerJoin(employees, eq(employees.id, timeEntries.employeeId))
        .where(sql`(${timeEntries.startedAt} at time zone ${timezone})::date between ${from}::date and ${to}::date`)
        .orderBy(asc(employees.firstName), asc(employees.lastName), asc(timeEntries.startedAt));
    const csv = toCsv([
        ["Name", "Email", "Date", "Type", "Start", "End", "Hours", "Break hours", "Note"],
        ...rows.map(({ person, entry, day, seconds, worked }) => [
            fullName(person), person.email, day, entry.kind === "break" ? (entry.paid ? "Paid break" : "Break") : "Work", formatTime(entry.startedAt, timezone), entry.endedAt ? formatTime(entry.endedAt, timezone) : "", entry.endedAt ? (worked / 3600).toFixed(2) : "", entry.endedAt && entry.kind === "break" ? (seconds / 3600).toFixed(2) : "", entry.note ?? "",
        ]),
    ]);
    return new Response(csv, {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendance-${from}-to-${to}.csv"`, "Cache-Control": "no-store" },
    });
}
