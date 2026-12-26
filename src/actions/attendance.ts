"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { employees, timeEntries } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { addDays, isDate } from "@/lib/dates";
import { type FormState, handle, pgCode, read, required, UserError } from "@/lib/form";
import { canSignOff } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

export async function clockIn(): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        await db.insert(timeEntries).values({ employeeId: viewer.id, startedAt: sql`now()` }).catch((error) => {
            if (pgCode(error) === "23505") throw new UserError("You're already clocked in.");
            throw error;
        });
        revalidatePath("/", "layout");
        return "Clocked in";
    });
}

export async function clockOut(): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const closed = await db.update(timeEntries).set({ endedAt: sql`now()` })
            .where(and(eq(timeEntries.employeeId, viewer.id), isNull(timeEntries.endedAt))).returning({ id: timeEntries.id });
        if (!closed.length) throw new UserError("You're not clocked in.");
        revalidatePath("/", "layout");
        return "Clocked out";
    });
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a start and end time.");
const entryForm = z.object({
    employeeId: z.uuid(),
    entryId: z.union([z.literal(""), z.uuid()]).optional(),
    date: z.string().refine(isDate, "Enter a date."),
    start: time,
    end: time,
    note: required("a reason for the change", 300),
});

async function lockForSignOff(tx: Tx, viewer: Awaited<ReturnType<typeof requireViewer>>, employeeId: string) {
    if (!canSignOff(viewer, employeeId)) throw new UserError("Only their manager or HR can change this time.");
    const [person] = await tx.select().from(employees).where(eq(employees.id, employeeId)).for("update");
    if (!person) throw new UserError("That person no longer exists.");
    return person;
}

/** Adds a finished entry, or replaces an existing one. Times are in the company time zone. */
export async function saveEntry(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const { timezone } = await getCompany();
        const input = read(entryForm, form);
        const endDate = input.end <= input.start ? addDays(input.date, 1) : input.date; // past midnight
        const start = sql`(${`${input.date} ${input.start}`}::timestamp at time zone ${timezone})`;
        const end = sql`(${`${endDate} ${input.end}`}::timestamp at time zone ${timezone})`;
        await db.transaction(async (tx) => {
            const person = await lockForSignOff(tx, viewer, input.employeeId);
            if (input.entryId) {
                const removed = await tx.delete(timeEntries)
                    .where(and(eq(timeEntries.id, input.entryId), eq(timeEntries.employeeId, person.id))).returning();
                if (!removed.length) throw new UserError("That entry was already changed. Reload the page and try again.");
            }
            const [check] = await tx.execute<{ future: boolean; clash: boolean }>(sql`
                select ${end} > now() as future, exists (
                    select 1 from time_entries where employee_id = ${person.id}
                    and started_at < ${end} and coalesce(ended_at, now()) > ${start}
                ) as clash`);
            if (check.future) throw new UserError("The end time is in the future.");
            if (check.clash) throw new UserError("This overlaps another entry.");
            await tx.insert(timeEntries).values({ employeeId: person.id, startedAt: start, endedAt: end, addedBy: viewer.id, note: input.note });
            await audit(tx, viewer, `${input.entryId ? "Corrected" : "Added"} time for ${fullName(person)}`, {
                date: input.date, start: input.start, end: input.end, reason: input.note,
            });
        });
        revalidatePath("/", "layout");
        return "Time saved";
    });
}

export async function deleteEntry(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const id = z.uuid().parse(form.get("entryId"));
        await db.transaction(async (tx) => {
            const [entry] = await tx.select().from(timeEntries).where(eq(timeEntries.id, id));
            if (!entry) throw new UserError("That entry was already removed.");
            const person = await lockForSignOff(tx, viewer, entry.employeeId);
            await tx.delete(timeEntries).where(eq(timeEntries.id, id));
            await audit(tx, viewer, `Removed time for ${fullName(person)}`, { startedAt: entry.startedAt, endedAt: entry.endedAt });
        });
        revalidatePath("/", "layout");
        return "Time removed";
    });
}
