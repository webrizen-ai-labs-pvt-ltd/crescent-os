import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees, leaveRequests, leaveTypes, timeEntries } from "@/db/schema";
import { canSignOff, type Viewer } from "./permissions";

/** An entry belongs to the day it started, in the company time zone. */
export const localDay = (timezone: string) => sql<string>`to_char(${timeEntries.startedAt} at time zone ${timezone}, 'YYYY-MM-DD')`;
export const entrySeconds = sql<number>`extract(epoch from coalesce(${timeEntries.endedAt}, now()) - ${timeEntries.startedAt})::int`;

/** Leaves out unpaid breaks. */
export const workedSeconds = sql<number>`case when ${timeEntries.paid} then ${entrySeconds} else 0 end`;

/** Entries that started on these days. The first line is wide enough for any time zone and lets the index do the work; the second is exact. */
export const startedBetween = (from: string, to: string, timezone: string) => sql`(
    ${timeEntries.startedAt} >= (${from}::date - 1)::timestamp at time zone 'UTC' and ${timeEntries.startedAt} < (${to}::date + 2)::timestamp at time zone 'UTC'
    and (${timeEntries.startedAt} at time zone ${timezone})::date between ${from}::date and ${to}::date)`;

export const entriesBetween = (employeeId: string, from: string, to: string, timezone: string) => {
    const day = localDay(timezone);
    return db.select({ id: timeEntries.id, startedAt: timeEntries.startedAt, endedAt: timeEntries.endedAt, note: timeEntries.note, addedBy: timeEntries.addedBy, kind: timeEntries.kind, paid: timeEntries.paid, day, seconds: entrySeconds, worked: workedSeconds })
        .from(timeEntries)
        .where(and(eq(timeEntries.employeeId, employeeId), startedBetween(from, to, timezone)))
        .orderBy(asc(timeEntries.startedAt));
};

export const openEntry = async (employeeId: string) =>
    (await db.select({ startedAt: timeEntries.startedAt, kind: timeEntries.kind, paid: timeEntries.paid, seconds: entrySeconds, worked: workedSeconds }).from(timeEntries)
        .where(and(eq(timeEntries.employeeId, employeeId), sql`${timeEntries.endedAt} is null`)))[0];

export const activePeople = () => db.select().from(employees).where(eq(employees.status, "active")).orderBy(asc(employees.firstName), asc(employees.lastName));
export const allDepartments = () => db.select().from(departments).orderBy(asc(departments.name));

/** Waiting requests this person can decide. */
export async function waitingFor(viewer: Viewer) {
    const rows = await db.select({ request: leaveRequests, person: employees, type: leaveTypes.name }).from(leaveRequests)
        .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
        .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
        .where(and(eq(leaveRequests.status, "pending"), eq(employees.status, "active"))).orderBy(asc(leaveRequests.startDate));
    return rows.filter((row) => canSignOff(viewer, row.person.id));
}

export async function balances(employeeId: string, year: string) {
    return db.select({
        id: leaveTypes.id, name: leaveTypes.name, daysPerYear: leaveTypes.daysPerYear, archived: leaveTypes.archived,
        used: sql<number>`coalesce(sum(${leaveRequests.days}), 0)::int`,
    }).from(leaveTypes).leftJoin(leaveRequests, and(
        eq(leaveRequests.typeId, leaveTypes.id), eq(leaveRequests.employeeId, employeeId),
        sql`${leaveRequests.status} in ('pending', 'approved')`,
        sql`${leaveRequests.startDate} between ${`${year}-01-01`}::date and ${`${year}-12-31`}::date`,
    )).where(eq(leaveTypes.archived, false)).groupBy(leaveTypes.id).orderBy(asc(leaveTypes.name));
}
