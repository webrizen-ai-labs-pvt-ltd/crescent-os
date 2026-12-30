"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { company, departments, holidays, leaveTypes, taskAssignersEnum } from "@/db/schema";
import { audit } from "@/lib/audit";
import { formatDate, isDate, isTimezone } from "@/lib/dates";
import { type FormState, handle, pgCode, read, required, UserError } from "@/lib/form";
import { mailConfigured, sendMail } from "@/lib/mail";
import { isAdmin, isHr, type Viewer } from "@/lib/permissions";
import { requireViewer } from "@/lib/session";

const change = (allowed: (viewer: Viewer) => boolean, run: (tx: Tx, viewer: Viewer) => Promise<string>) =>
    handle(async () => {
        const viewer = await requireViewer(allowed);
        const message = await db.transaction((tx) => run(tx, viewer)).catch((error) => {
            if (pgCode(error) === "23505") throw new UserError("That already exists.");
            throw error;
        });
        revalidatePath("/", "layout");
        return message;
    });

export async function saveCompany(_: FormState, form: FormData): Promise<FormState> {
    return change(isAdmin, async (tx, viewer) => {
        const input = read(z.object({
            name: required("a company name"),
            timezone: z.string().refine(isTimezone, "Choose a time zone from the list."),
            hoursPerDay: z.coerce.number("Enter the hours in a working day.").min(1, "Enter at least 1 hour.").max(24, "A day has at most 24 hours."),
        }), form);
        const workDays = z.array(z.coerce.number().int().min(0).max(6)).min(1, "Choose at least one working day.").parse(form.getAll("workDays"));
        const paidBreaks = form.get("paidBreaks") === "on";
        const taskAssigners = z.enum(taskAssignersEnum.enumValues, "Choose who can give work.").parse(form.get("taskAssigners"));
        await tx.update(company).set({ ...input, paidBreaks, taskAssigners, workDays: [...new Set(workDays)].sort() });
        await audit(tx, viewer, "Updated company settings", { ...input, workDays, paidBreaks, taskAssigners });
        return "Company settings saved";
    });
}

export async function addDepartment(_: FormState, form: FormData): Promise<FormState> {
    return change(isHr, async (tx, viewer) => {
        const { name } = read(z.object({ name: required("a department name", 80) }), form);
        await tx.insert(departments).values({ name });
        await audit(tx, viewer, `Added the ${name} department`);
        return "Department added";
    });
}

export async function removeDepartment(_: FormState, form: FormData): Promise<FormState> {
    return change(isHr, async (tx, viewer) => {
        const [removed] = await tx.delete(departments).where(eq(departments.id, z.uuid().parse(form.get("id")))).returning();
        if (removed) await audit(tx, viewer, `Removed the ${removed.name} department`);
        return "Department removed";
    });
}

const typeForm = z.object({
    name: required("a name", 80),
    daysPerYear: z.union([z.literal("").transform(() => null), z.coerce.number("Enter a number of days.").int("Use whole days.").min(0).max(366)]),
});

export async function saveLeaveType(_: FormState, form: FormData): Promise<FormState> {
    return change(isHr, async (tx, viewer) => {
        const input = read(typeForm, form);
        const id = form.get("id");
        if (id) await tx.update(leaveTypes).set(input).where(eq(leaveTypes.id, z.uuid().parse(id)));
        else await tx.insert(leaveTypes).values(input);
        await audit(tx, viewer, `${id ? "Updated" : "Added"} leave type ${input.name}`, { daysPerYear: input.daysPerYear });
        return "Leave type saved";
    });
}

export async function toggleLeaveType(_: FormState, form: FormData): Promise<FormState> {
    return change(isHr, async (tx, viewer) => {
        const archived = form.get("archived") === "true";
        const [type] = await tx.update(leaveTypes).set({ archived }).where(eq(leaveTypes.id, z.uuid().parse(form.get("id")))).returning();
        if (type) await audit(tx, viewer, `${archived ? "Archived" : "Restored"} leave type ${type.name}`);
        return archived ? "Leave type archived" : "Leave type restored";
    });
}

export async function addHoliday(_: FormState, form: FormData): Promise<FormState> {
    return change(isHr, async (tx, viewer) => {
        const input = read(z.object({ name: required("a holiday name", 80), date: z.string().refine(isDate, "Enter a date.") }), form);
        await tx.insert(holidays).values(input);
        await audit(tx, viewer, `Added holiday ${input.name} on ${formatDate(input.date)}`);
        return "Holiday added";
    });
}

export async function removeHoliday(_: FormState, form: FormData): Promise<FormState> {
    return change(isHr, async (tx, viewer) => {
        const [removed] = await tx.delete(holidays).where(eq(holidays.date, z.string().refine(isDate).parse(form.get("date")))).returning();
        if (removed) await audit(tx, viewer, `Removed holiday ${removed.name}`);
        return "Holiday removed";
    });
}

export async function sendTestEmail(): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isAdmin);
        if (!mailConfigured()) throw new UserError("Set SMTP_HOST in your server settings and restart first.");
        try {
            await sendMail({ to: viewer.email, subject: "Crescent OS can send email", lines: ["Your email settings work."] });
        } catch (error) {
            throw new UserError(`The mail server refused: ${error instanceof Error ? error.message : "unknown error"}`);
        }
        return `Test email sent to ${viewer.email}`;
    });
}
