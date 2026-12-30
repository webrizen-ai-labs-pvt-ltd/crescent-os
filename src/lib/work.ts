import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, lte, max, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { employees, leaveRequests, type Task, tasks } from "@/db/schema";
import { addDays } from "./dates";
import type { Viewer } from "./permissions";

export type PlannedTask = Task & { by: string | null };

/** Everything due in a week. For the current week also what is late and what comes after it, so nothing stays out of sight. */
export async function weekOf(ids: string[], monday: string, thisWeek: boolean) {
    if (!ids.length) return [];
    const inWeek = and(gte(tasks.dueDate, monday), lte(tasks.dueDate, addDays(monday, 6)));
    return db.select().from(tasks).where(and(inArray(tasks.employeeId, ids), thisWeek ? or(inWeek, ne(tasks.status, "done")) : inWeek)).orderBy(asc(tasks.dueDate), asc(tasks.createdAt));
}

/** Adds who gave each task, when that was someone else. */
export async function withGiver(list: Task[]): Promise<PlannedTask[]> {
    const ids = [...new Set(list.flatMap(({ createdBy, employeeId }) => (createdBy && createdBy !== employeeId ? [createdBy] : [])))];
    const givers = ids.length ? await db.select({ id: employees.id, first: employees.firstName, last: employees.lastName }).from(employees).where(inArray(employees.id, ids)) : [];
    const names = new Map(givers.map(({ id, first, last }) => [id, `${first} ${last}`]));
    return list.map((task) => ({ ...task, by: (task.createdBy !== task.employeeId && names.get(task.createdBy ?? "")) || null }));
}

/** Stuck work this person gave out or whose owner reports to them. */
const needsMe = (viewer: Viewer) => and(
    eq(tasks.status, "stuck"), ne(tasks.employeeId, viewer.id), eq(employees.status, "active"),
    or(eq(tasks.createdBy, viewer.id), eq(employees.managerId, viewer.id)),
);

export const stuckFor = (viewer: Viewer) =>
    db.select({ task: tasks, person: employees }).from(tasks).innerJoin(employees, eq(employees.id, tasks.employeeId)).where(needsMe(viewer)).orderBy(asc(tasks.dueDate));

/** For the number in the menu: own work due by today, plus others who are stuck. */
export async function workWaiting(viewer: Viewer, today: string) {
    const [[own], [stuck]] = await Promise.all([
        db.select({ n: count() }).from(tasks).where(and(eq(tasks.employeeId, viewer.id), ne(tasks.status, "done"), lte(tasks.dueDate, today))),
        db.select({ n: count() }).from(tasks).innerJoin(employees, eq(employees.id, tasks.employeeId)).where(needsMe(viewer)),
    ]);
    return own.n + stuck.n;
}

/** Names already in use, newest first. Only from work this person can see, because a name can give something away. */
export const projectNames = async (ids: string[]) => ids.length
    ? (await db.select({ name: tasks.project }).from(tasks).where(and(isNotNull(tasks.project), inArray(tasks.employeeId, ids)))
        .groupBy(tasks.project).orderBy(desc(max(tasks.createdAt))).limit(50)).map(({ name }) => name!)
    : [];

/** How each project is going, across the people this viewer can see. */
export const projectProgress = (ids: string[], today: string, name?: string) => db.select({
    name: tasks.project,
    total: count(),
    done: sql<number>`count(*) filter (where ${tasks.status} = 'done')::int`,
    stuck: sql<number>`count(*) filter (where ${tasks.status} = 'stuck')::int`,
    late: sql<number>`count(*) filter (where ${tasks.status} <> 'done' and ${tasks.dueDate} < ${today})::int`,
    next: sql<string | null>`min(${tasks.dueDate}) filter (where ${tasks.status} <> 'done' and ${tasks.dueDate} >= ${today})`,
    people: sql<number>`count(distinct ${tasks.employeeId})::int`,
}).from(tasks).where(and(name === undefined ? isNotNull(tasks.project) : eq(tasks.project, name), inArray(tasks.employeeId, ids))).groupBy(tasks.project).orderBy(sql`bool_and(${tasks.status} = 'done')`, asc(tasks.project));

/** Rows carry their own buttons, so hundreds would make the page slow to open. */
export const PROJECT_TASKS = 60;

/** Open work first, then the most recently finished. */
export const projectTasks = (ids: string[], project: string) => db.select().from(tasks).where(and(eq(tasks.project, project), inArray(tasks.employeeId, ids)))
    .orderBy(sql`${tasks.status} = 'done'`, sql`case when ${tasks.status} = 'done' then null else ${tasks.dueDate} end`, desc(tasks.doneAt)).limit(PROJECT_TASKS);

/** Late work that can be moved into the current week. */
export const lateOf = (employeeId: string, monday: string) => and(eq(tasks.employeeId, employeeId), ne(tasks.status, "done"), lt(tasks.dueDate, monday));

/** Approved leave in a week, so nobody plans work for someone who is away. */
export async function awayIn(ids: string[], monday: string) {
    if (!ids.length) return new Map<string, { from: string; to: string }>();
    const rows = await db.select({ id: leaveRequests.employeeId, from: leaveRequests.startDate, to: leaveRequests.endDate }).from(leaveRequests)
        .where(and(inArray(leaveRequests.employeeId, ids), eq(leaveRequests.status, "approved"), lte(leaveRequests.startDate, addDays(monday, 6)), gte(leaveRequests.endDate, monday))).orderBy(desc(leaveRequests.startDate));
    return new Map(rows.map(({ id, ...dates }) => [id, dates]));
}

