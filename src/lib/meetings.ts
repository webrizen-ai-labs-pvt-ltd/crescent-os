import "server-only";
import { and, asc, count, eq, gte, inArray, lt, lte, ne, type SQL, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { type Company, type Employee, type Meeting, meetingNotes, meetingPeople, meetings, tasks } from "@/db/schema";
import type { Viewer } from "./permissions";
import { activePeople } from "./queries";
import { fallsOn } from "./schedule";

/** Who is in a meeting today. New people in a team or department are in it without anyone inviting them. */
export function attendees(meeting: Meeting, picked: ReadonlySet<string>, people: Employee[]) {
    const manager = new Map(people.map(({ id, managerId }) => [id, managerId]));
    const inTeam = (id: string) => {
        const seen = new Set<string>();
        for (let above = manager.get(id); above && !seen.has(above); above = manager.get(above)) {
            if (above === meeting.organiserId) return true;
            seen.add(above);
        }
        return false;
    };
    return people.filter(({ id, departmentId }) => id === meeting.organiserId || {
        everyone: () => true,
        department: () => departmentId !== null && departmentId === meeting.departmentId,
        team: () => inTeam(id),
        people: () => picked.has(id),
    }[meeting.audience]());
}

export type FullMeeting = { meeting: Meeting; people: Employee[] };

/** Every meeting this person is in. Nobody else can open them, whatever their role, so notes can be honest. */
export const meetingsOf = cache(async (viewerId: string): Promise<FullMeeting[]> => {
    const [all, picked, people] = await Promise.all([db.select().from(meetings).orderBy(asc(meetings.time), asc(meetings.title)), db.select().from(meetingPeople), activePeople()]);
    const byMeeting = Map.groupBy(picked, ({ meetingId }) => meetingId);
    return all.map((meeting) => ({ meeting, people: attendees(meeting, new Set(byMeeting.get(meeting.id)?.map(({ employeeId }) => employeeId)), people) }))
        .filter(({ people }) => people.some(({ id }) => id === viewerId));
});

export async function meetingFor(viewer: Viewer, id: string): Promise<FullMeeting | null> {
    const [[meeting], picked, people] = await Promise.all([db.select().from(meetings).where(eq(meetings.id, id)), db.select().from(meetingPeople).where(eq(meetingPeople.meetingId, id)), activePeople()]);
    if (!meeting) return null;
    const inIt = attendees(meeting, new Set(picked.map(({ employeeId }) => employeeId)), people);
    return inIt.some((person) => person.id === viewer.id) ? { meeting, people: inIt } : null;
}

export const notesOf = (id: string, date: string) => db.select().from(meetingNotes).where(and(eq(meetingNotes.meetingId, id), eq(meetingNotes.date, date))).orderBy(asc(meetingNotes.createdAt));
export const actionsOf = (id: string, date: string) => db.select().from(tasks).where(and(eq(tasks.meetingId, id), eq(tasks.meetingDate, date))).orderBy(asc(tasks.createdAt));

/** Days something was written down, newest first. They stay reachable when the day of the meeting changes. */
export async function writtenDays(id: string) {
    const [notes, actions] = await Promise.all([
        db.selectDistinct({ date: meetingNotes.date }).from(meetingNotes).where(eq(meetingNotes.meetingId, id)),
        db.selectDistinct({ date: tasks.meetingDate }).from(tasks).where(eq(tasks.meetingId, id)),
    ]);
    return [...new Set([...notes, ...actions].map(({ date }) => date!))].sort().reverse();
}

export const isDayOf = async (meeting: Meeting, date: string, { workDays }: Company) => fallsOn(meeting, date, workDays) || (await writtenDays(meeting.id)).includes(date);

export const AGENDA = 40;

/** The team's tasks, sorted the way a review goes. `since` is the meeting before, `until` the one after. */
export async function agenda(ids: string[], { since, until, now, today, timezone, time }: { since: string; until: string; now: string | null; today: string; timezone: string; time: string }) {
    const moment = (date: string) => sql`((${date}::date + ${time}::time) at time zone ${timezone})`;
    const pick = async (where: SQL | undefined, order: SQL) => {
        const all = and(inArray(tasks.employeeId, ids), where);
        const [list, [{ total }]] = await Promise.all([db.select().from(tasks).where(all).orderBy(order, asc(tasks.id)).limit(AGENDA), db.select({ total: count() }).from(tasks).where(all)]);
        return { list, total };
    };
    const open = and(ne(tasks.status, "done"), ne(tasks.status, "stuck"));
    const done = pick(and(eq(tasks.status, "done"), sql`${tasks.doneAt} >= ${moment(since)}`, now ? sql`${tasks.doneAt} < ${moment(now)}` : undefined), sql`${tasks.doneAt}`);
    if (now) return { done: await done };
    const [stuck, late, next, finished] = await Promise.all([
        pick(eq(tasks.status, "stuck"), sql`${tasks.dueDate}`),
        pick(and(open, lt(tasks.dueDate, today)), sql`${tasks.dueDate}`),
        pick(and(open, gte(tasks.dueDate, today), lte(tasks.dueDate, until)), sql`${tasks.dueDate}`),
        done,
    ]);
    return { stuck, late, done: finished, next };
}
