"use server";

import { eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { type Company, type Employee, employees, tasks } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { appUrl } from "@/lib/auth";
import { addDays, formatDate, isDate, todayIn, weekday, weekStart } from "@/lib/dates";
import { type FormState, handle, optional, read, required, UserError } from "@/lib/form";
import { type Mail, sendMailQuietly } from "@/lib/mail";
import { canAssignTo, canChangeTask, canEditPerson, canMoveTask, canPlanFor, type Viewer } from "@/lib/permissions";
import { isDayOf, meetingFor } from "@/lib/meetings";
import { getCompany, requireViewer } from "@/lib/session";
import { allow } from "@/lib/throttle";
import { lateOf } from "@/lib/work";

const taskForm = z.object({
    title: required("what needs to be done", 160),
    deliverable: optional(500),
    dueDate: z.string().refine(isDate, "Enter a due date."),
    project: optional(60),
    link: optional(500).refine((value) => !value || /^https?:\/\/[^\s/]+/i.test(value), "A link starts with https://"),
});

/** "website" and "Website" are the same project, so the first spelling wins. */
async function sameProject(tx: Tx, project: string | null) {
    if (!project) return null;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(lower(${project})))`); // two people may start it at the same moment
    const [found] = await tx.select({ name: tasks.project }).from(tasks).where(sql`lower(${tasks.project}) = lower(${project})`).limit(1);
    return found?.name ?? project;
}

/** People who haven't joined yet find their work when they first sign in. */
const tell = (person: Employee, mail: Omit<Mail, "to">, ready: () => Promise<boolean> = async () => true) => {
    if (person.userId && person.status === "active") after(async () => {
        if (await ready()) await sendMailQuietly({ ...mail, to: person.email });
    });
};

/** Action points remember the meeting where they were agreed. */
async function fromMeeting(viewer: Viewer, company: Company, form: FormData) {
    const meetingId = form.get("meetingId");
    if (!meetingId) return {};
    const { date } = z.object({ date: z.string().refine(isDate) }).parse({ date: form.get("meetingDate") });
    const found = await meetingFor(viewer, z.uuid().parse(meetingId));
    if (!found || !(await isDayOf(found.meeting, date, company))) throw new UserError("You can't add to this meeting.");
    return { meetingId: found.meeting.id, meetingDate: date };
}

export async function saveTask(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const rules = await getCompany();
        const input = read(taskForm, form);
        const id = form.get("id");
        // Looked up before the transaction: asking for a second connection while holding one can leave everyone waiting for each other.
        const meeting = await fromMeeting(viewer, rules, form);
        const person = await db.transaction(async (tx) => {
            let employeeId: string;
            if (id) {
                const [task] = await tx.select().from(tasks).where(eq(tasks.id, z.uuid().parse(id))).for("update");
                if (!task || !canChangeTask(viewer, task, rules)) throw new UserError("You can't change this task.");
                employeeId = task.employeeId;
            } else {
                employeeId = z.uuid("Choose who this is for.").parse(form.get("employeeId"));
                if (!canAssignTo(viewer, employeeId, rules)) throw new UserError("You can't give work to this person.");
            }
            const [person] = await tx.select().from(employees).where(eq(employees.id, employeeId)).for("share");
            if (!person || (!id && person.status !== "active")) throw new UserError("Choose someone who still works here.");
            if (employeeId !== viewer.id && !input.deliverable) throw new UserError(`Say what ${person.firstName} should deliver, so you both know when it's done.`);
            const values = { ...input, project: await sameProject(tx, input.project) };
            if (id) await tx.update(tasks).set(values).where(eq(tasks.id, z.uuid().parse(id)));
            else await tx.insert(tasks).values({ ...values, ...meeting, employeeId, createdBy: viewer.id });
            if (employeeId !== viewer.id) await audit(tx, viewer, `${id ? "Changed" : "Gave"} a task ${id ? "of" : "to"} ${fullName(person)}`, { task: input.title, due: input.dueDate });
            return person;
        });
        // Planning a week means many tasks in a row, and one email about them is enough.
        if (!id && person.id !== viewer.id) tell(person, {
            subject: `${fullName(viewer)} gave you work`,
            lines: [`${input.title}. Due ${formatDate(input.dueDate)}.`, "There may be more in your plan."],
            action: { label: "See your work", url: `${appUrl.origin}/work` },
        }, () => allow("work-mail", person.id, 1, 60 * 60_000));
        revalidatePath("/", "layout");
        return id ? "Task saved" : person.id === viewer.id ? "Task added" : `Task given to ${person.firstName}`;
    });
}

export async function removeTask(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const rules = await getCompany();
        await db.transaction(async (tx) => {
            const [row] = await tx.select({ task: tasks, person: employees }).from(tasks).innerJoin(employees, eq(employees.id, tasks.employeeId))
                .where(eq(tasks.id, z.uuid().parse(form.get("id")))).for("update", { of: tasks });
            if (!row || !canChangeTask(viewer, row.task, rules)) throw new UserError("You can't remove this task.");
            await tx.delete(tasks).where(eq(tasks.id, row.task.id));
            if (row.person.id !== viewer.id) await audit(tx, viewer, `Removed a task of ${fullName(row.person)}`, { task: row.task.title });
        });
        revalidatePath("/", "layout");
        return "Task removed";
    });
}

const moved = { todo: "Moved back to to do", doing: "Started", stuck: "Marked as stuck", done: "Well done" } as const;

export async function moveTask(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const rules = await getCompany();
        const { id, status, reason } = read(z.object({ id: z.uuid(), status: z.enum(["todo", "doing", "stuck", "done"]), reason: optional(300) }), form);
        if (status === "stuck" && !reason) throw new UserError("Say what's in the way, so someone can help.");
        const { task, person } = await db.transaction(async (tx) => {
            const [row] = await tx.select({ task: tasks, person: employees }).from(tasks).innerJoin(employees, eq(employees.id, tasks.employeeId)).where(eq(tasks.id, id)).for("update", { of: tasks });
            if (!row || !canMoveTask(viewer, row.task, rules)) throw new UserError("You can't change this task.");
            if (row.task.status !== status || status === "stuck") {
                await tx.update(tasks).set({ status, stuckReason: status === "stuck" ? reason : null, doneAt: status === "done" ? new Date() : null }).where(eq(tasks.id, id));
            }
            return row;
        });
        // Whoever gave the work can usually unblock it. For someone's own task that is their manager.
        const helper = task.createdBy && task.createdBy !== person.id ? task.createdBy : person.managerId;
        if (status === "stuck" && task.status !== "stuck" && helper && helper !== viewer.id) {
            const [one] = await db.select().from(employees).where(eq(employees.id, helper));
            if (one) tell(one, {
                subject: `${fullName(person)} is stuck`,
                lines: [`${task.title}. Due ${formatDate(task.dueDate)}.`, `What's in the way: ${reason}`],
                action: { label: "See the task", url: `${appUrl.origin}/work?view=team&person=${person.id}` },
            });
        }
        revalidatePath("/", "layout");
        return moved[status];
    });
}

/** Brings late tasks into this week, on the same weekday but never in the past. */
export async function carryOver(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const rules = await getCompany();
        const employeeId = z.uuid().parse(form.get("employeeId"));
        const today = todayIn(rules.timezone);
        const monday = weekStart(today);
        const count = await db.transaction(async (tx) => {
            const [person] = await tx.select().from(employees).where(eq(employees.id, employeeId));
            const late = (await tx.select().from(tasks).where(lateOf(employeeId, monday)).for("update")).filter((task) => canChangeTask(viewer, task, rules));
            if (!person || !late.length) throw new UserError("There's nothing here that you can move.");
            const byDay = Map.groupBy(late, ({ dueDate }) => {
                const day = addDays(monday, (weekday(dueDate) + 6) % 7);
                return day < today ? today : day;
            });
            for (const [dueDate, group] of byDay) await tx.update(tasks).set({ dueDate }).where(inArray(tasks.id, group.map(({ id }) => id)));
            if (employeeId !== viewer.id) await audit(tx, viewer, `Moved late work of ${fullName(person)} to this week`, { tasks: late.map(({ title }) => title) });
            return late.length;
        });
        revalidatePath("/", "layout");
        return `Moved ${count} ${count === 1 ? "task" : "tasks"} to this week`;
    });
}

export async function saveResponsibilities(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const rules = await getCompany();
        const { id, responsibilities } = read(z.object({ id: z.uuid(), responsibilities: optional(1000) }), form);
        await db.transaction(async (tx) => {
            const [person] = await tx.select().from(employees).where(eq(employees.id, id)).for("update");
            if (!person || !(canPlanFor(viewer, id, rules) || canEditPerson(viewer, person))) throw new UserError("You can't change what this person is responsible for.");
            await tx.update(employees).set({ responsibilities }).where(eq(employees.id, id));
            await audit(tx, viewer, `Updated what ${fullName(person)} is responsible for`, { from: person.responsibilities, to: responsibilities });
        });
        revalidatePath("/", "layout");
        return "Responsibilities saved";
    });
}
