import { and, asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { employees, timeEntries } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { csvRows, CSV_START } from "@/lib/csv";
import { formatTime, isDate } from "@/lib/dates";
import { isHr } from "@/lib/permissions";
import { entrySeconds, localDay, startedBetween, workedSeconds } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

/** People per step. Small enough that others can use the app while a long export runs. */
const STEP = 10;

export async function GET(request: Request) {
    await requireViewer(isHr);
    const { timezone } = await getCompany();
    const query = new URL(request.url).searchParams;
    const from = query.get("from");
    const to = query.get("to");
    if (!isDate(from) || !isDate(to) || to < from) return new Response("Choose a valid date range.", { status: 400 });

    const people = await db.select().from(employees).orderBy(asc(employees.firstName), asc(employees.lastName), asc(employees.id));
    const load = (ids: string[]) => db.select({ entry: timeEntries, day: localDay(timezone), seconds: entrySeconds, worked: workedSeconds }).from(timeEntries)
        .where(and(inArray(timeEntries.employeeId, ids), startedBetween(from, to, timezone))).orderBy(asc(timeEntries.startedAt));

    async function* lines() {
        yield CSV_START + csvRows([["Name", "Email", "Date", "Type", "Start", "End", "Hours", "Break hours", "Note"]]);
        for (let start = 0; start < people.length; start += STEP) {
            const group = people.slice(start, start + STEP);
            const byPerson = Map.groupBy(await load(group.map((person) => person.id)), (row) => row.entry.employeeId);
            for (const person of group) {
                const rows = byPerson.get(person.id);
                if (rows) yield csvRows(rows.map(({ entry, day, seconds, worked }) => [
                    fullName(person), person.email, day, entry.kind === "break" ? (entry.paid ? "Paid break" : "Break") : "Work", formatTime(entry.startedAt, timezone), entry.endedAt ? formatTime(entry.endedAt, timezone) : "", entry.endedAt ? (worked / 3600).toFixed(2) : "", entry.endedAt && entry.kind === "break" ? (seconds / 3600).toFixed(2) : "", entry.note ?? "",
                ]));
            }
        }
    }
    const encoder = new TextEncoder();
    const chunks = lines();
    const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
            const { value, done } = await chunks.next();
            if (done) controller.close();
            else controller.enqueue(encoder.encode(value));
        },
        async cancel() {
            await chunks.return(undefined);
        },
    });
    return new Response(body, {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendance-${from}-to-${to}.csv"`, "Cache-Control": "no-store" },
    });
}
