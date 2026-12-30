"use server";

import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { type Employee, employees, employmentEnum, invites, leaveRequests, meetings, onboardingTasks, roleEnum, session, tasks, timeEntries, user } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { appUrl } from "@/lib/auth";
import { isDate, todayIn } from "@/lib/dates";
import { emailField, type FormState, handle, optional, pgCode, read, required, UserError } from "@/lib/form";
import { createInvite, INVITE_DAYS } from "@/lib/invites";
import { mailConfigured, sendMailQuietly } from "@/lib/mail";
import { giveChecklist } from "@/lib/onboarding";
import { tellManager } from "@/lib/onboarding-mail";
import { canEditPerson, isAdmin, isHr } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

const dateField = (label: string) => z.string().refine(isDate, `Enter ${label}.`);
const idOrNone = z.union([z.literal(""), z.uuid()]).optional().transform((value) => value || null);

const personForm = z.object({
    firstName: required("a first name", 60),
    lastName: required("a last name", 60),
    email: emailField,
    jobTitle: required("a job title"),
    departmentId: idOrNone,
    managerId: idOrNone,
    employmentType: z.enum(employmentEnum.enumValues),
    startDate: dateField("a start date"),
    role: z.enum(roleEnum.enumValues).optional(),
});

const detailsForm = z.object({
    phone: optional(40),
    personalEmail: z.union([z.literal(""), emailField]).optional().transform((value) => value || null),
    address: optional(500),
    emergencyName: optional(120),
    emergencyPhone: optional(40),
});

async function sendInvite(person: Employee, token: string) {
    const { name } = await getCompany();
    after(() => sendMailQuietly({
        to: person.email,
        subject: `Join ${name} on Crescent OS`,
        lines: [`Hi ${person.firstName},`, `${name} uses Crescent OS for attendance, leave and people records. Your account is ready.`],
        action: { label: "Accept invite", url: `${appUrl.origin}/invite?token=${token}` },
        footnote: `This link works once and expires in ${INVITE_DAYS} days.`,
    }));
}

const inviteResult = async (person: Employee) => (await mailConfigured())
    ? `Invite sent to ${person.email}`
    : "Invite created, but email isn't set up. An admin can connect it in Settings, then send the invite again";

const emailTaken = (error: unknown): never => {
    if (pgCode(error) === "23505") throw new UserError("Someone already uses that work email.");
    throw error;
};

async function loadEditable(tx: Tx, viewer: Awaited<ReturnType<typeof requireViewer>>, id: unknown) {
    const [person] = await tx.select().from(employees).where(eq(employees.id, z.uuid().parse(id))).for("update");
    if (!person || !canEditPerson(viewer, person)) throw new UserError("You can't change this person's record.");
    return person;
}

/** Locks the admin rows, so two admins can't remove each other at the same moment. */
async function keepOneAdmin(tx: Tx, leaving: string) {
    const admins = await tx.select({ id: employees.id }).from(employees)
        .where(and(eq(employees.role, "admin"), eq(employees.status, "active"))).orderBy(employees.id).for("update");
    if (!admins.some((admin) => admin.id !== leaving)) throw new UserError("This is the only admin. Make someone else an admin first.");
}

async function checkManager(tx: Tx, managerId: string | null, personId?: string) {
    if (!managerId) return;
    // One manager change at a time, or two made at the same moment could still form a loop.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('crescent:managers'))`);
    const [manager] = await tx.select({ id: employees.id }).from(employees).where(and(eq(employees.id, managerId), eq(employees.status, "active")));
    if (!manager) throw new UserError("Choose a manager who still works here.");
    if (!personId) return;
    const loop = await tx.execute(sql`
        with recursive up as (
            select id, manager_id from employees where id = ${managerId}
            union
            select e.id, e.manager_id from employees e join up on e.id = up.manager_id
        ) select 1 from up where id = ${personId}`);
    if (loop.length) throw new UserError("That manager reports to this person, directly or through others. Choose someone else.");
}

export async function addPerson(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        const input = read(personForm, form);
        const role = isAdmin(viewer) ? (input.role ?? "employee") : "employee";
        const canAssign = isAdmin(viewer) && form.get("canAssign") === "on";
        const invite = form.get("invite") === "on";
        const onboard = form.get("onboard") === "on";
        const { timezone } = await getCompany();
        const { person, token, managerSteps } = await db.transaction(async (tx) => {
            await checkManager(tx, input.managerId);
            const [person] = await tx.insert(employees).values({ ...input, role, canAssign }).returning();
            await audit(tx, viewer, `Added ${fullName(person)}`, { role, canAssign });
            const managerSteps = onboard ? await giveChecklist(tx, viewer, person, todayIn(timezone)) : 0;
            return { person, managerSteps, token: invite ? await createInvite(tx, person) : null };
        }).catch(emailTaken);
        if (token) await sendInvite(person, token);
        tellManager(viewer, person, managerSteps);
        revalidatePath("/", "layout");
        redirect(`/people/${person.id}`);
    });
}

export async function updatePerson(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        const input = read(personForm, form);
        const { timezone } = await getCompany();
        await db.transaction(async (tx) => {
            const person = await loadEditable(tx, viewer, form.get("id"));
            const role = isAdmin(viewer) ? (input.role ?? person.role) : person.role;
            if (person.role === "admin" && role !== "admin") await keepOneAdmin(tx, person.id);
            await checkManager(tx, input.managerId, person.id);
            const canAssign = isAdmin(viewer) ? form.get("canAssign") === "on" : person.canAssign;
            const next = { ...input, role, canAssign };
            const changed = (Object.keys(next) as (keyof typeof next)[]).filter((key) => (next[key] ?? null) !== person[key]);
            if (!changed.length) return;
            await tx.update(employees).set(next).where(eq(employees.id, person.id));
            // When someone starts later or sooner than planned, their open onboarding steps move along.
            if (changed.includes("startDate") && next.startDate > todayIn(timezone)) {
                await tx.update(onboardingTasks).set({ dueDate: sql`greatest(${onboardingTasks.dueDate} + (${next.startDate}::date - ${person.startDate}::date), ${todayIn(timezone)}::date)` })
                    .where(and(eq(onboardingTasks.employeeId, person.id), isNull(onboardingTasks.doneAt)));
            }
            if (person.userId) {
                await tx.update(user).set({ email: next.email, name: fullName(next) }).where(eq(user.id, person.userId));
                if (changed.includes("email")) {
                    await tx.delete(session).where(eq(session.userId, person.userId));
                    await tx.delete(invites).where(eq(invites.employeeId, person.id));
                }
            }
            const show = (source: Partial<Record<string, unknown>>) => Object.fromEntries(changed.map((key) => [key, source[key] ?? null]));
            await audit(tx, viewer, `Updated ${fullName(next)}'s job details`, { from: show(person), to: show(next) });
        }).catch(emailTaken);
        revalidatePath("/", "layout");
        return "Changes saved";
    });
}

/** Personal details: people keep their own up to date, HR can help. */
export async function updateDetails(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const input = read(detailsForm, form);
        await db.transaction(async (tx) => {
            const id = z.uuid().parse(form.get("id"));
            const [person] = await tx.select().from(employees).where(eq(employees.id, id)).for("update");
            if (!person || (person.id !== viewer.id && !canEditPerson(viewer, person))) throw new UserError("You can't change this person's record.");
            await tx.update(employees).set(input).where(eq(employees.id, id));
            // Field names only: personal values don't belong in a log.
            const fields = (Object.keys(input) as (keyof typeof input)[]).filter((key) => input[key] !== person[key]);
            if (fields.length) await audit(tx, viewer, `Updated ${fullName(person)}'s personal details`, { fields });
        });
        revalidatePath("/", "layout");
        return "Changes saved";
    });
}

export async function invitePerson(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        const { person, token } = await db.transaction(async (tx) => {
            const person = await loadEditable(tx, viewer, form.get("id"));
            if (person.status !== "active") throw new UserError("This person has left. Bring them back before inviting them.");
            const token = await createInvite(tx, person);
            await audit(tx, viewer, `Invited ${fullName(person)}`);
            return { person, token };
        });
        await sendInvite(person, token);
        revalidatePath("/people", "layout");
        return await inviteResult(person);
    });
}

export async function markAsLeft(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        const endDate = dateField("their last day").parse(form.get("endDate"));
        await db.transaction(async (tx) => {
            const person = await loadEditable(tx, viewer, form.get("id"));
            if (person.id === viewer.id) throw new UserError("You can't mark yourself as left. Ask another admin or HR.");
            if (person.status === "left") throw new UserError("This person is already marked as left.");
            if (endDate < person.startDate) throw new UserError("Their last day can't be before their start date.");
            if (person.role === "admin") await keepOneAdmin(tx, person.id);
            await tx.update(employees).set({ status: "left", endDate }).where(eq(employees.id, person.id));
            await tx.update(employees).set({ managerId: person.managerId }).where(eq(employees.managerId, person.id));
            await tx.update(timeEntries).set({ endedAt: sql`now()` }).where(and(eq(timeEntries.employeeId, person.id), sql`${timeEntries.endedAt} is null`));
            await tx.update(leaveRequests).set({ status: "cancelled" }).where(and(eq(leaveRequests.employeeId, person.id), eq(leaveRequests.status, "pending")));
            // Unfinished work goes to their manager, so it isn't forgotten.
            await tx.update(tasks).set({ employeeId: person.managerId ?? viewer.id }).where(and(eq(tasks.employeeId, person.id), ne(tasks.status, "done")));
            await tx.update(meetings).set({ organiserId: person.managerId ?? viewer.id }).where(eq(meetings.organiserId, person.id));
            await tx.delete(invites).where(eq(invites.employeeId, person.id));
            if (person.userId) await tx.delete(session).where(eq(session.userId, person.userId));
            await audit(tx, viewer, `Marked ${fullName(person)} as left`, { endDate });
        });
        revalidatePath("/", "layout");
        return "Marked as left and signed out everywhere";
    });
}

export async function bringBack(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        await db.transaction(async (tx) => {
            const person = await loadEditable(tx, viewer, form.get("id"));
            await tx.update(employees).set({ status: "active", endDate: null }).where(and(eq(employees.id, person.id), ne(employees.status, "active")));
            await audit(tx, viewer, `Brought ${fullName(person)} back`);
        });
        revalidatePath("/", "layout");
        return "They can sign in again";
    });
}
