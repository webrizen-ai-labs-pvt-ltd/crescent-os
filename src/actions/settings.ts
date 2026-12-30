"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { company, departments, holidays, leaveTypes, mailSettings, taskAssignersEnum } from "@/db/schema";
import { audit } from "@/lib/audit";
import { formatDate, isDate, isTimezone } from "@/lib/dates";
import { emailField, type FormState, handle, optional, pgCode, read, required, UserError } from "@/lib/form";
import { findMail, type MailServer, sendMail } from "@/lib/mail";
import { isAdmin, isHr, type Viewer } from "@/lib/permissions";
import { lock } from "@/lib/secret";
import { getCompany, requireViewer } from "@/lib/session";
import { allow } from "@/lib/throttle";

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

const hosts = { google: { host: "smtp.gmail.com", port: 465 }, resend: { host: "smtp.resend.com", port: 465 } } as const;

const mailForm = z.object({
    provider: z.enum(["google", "resend", "other"], "Choose your email provider."),
    host: optional(253).refine((value) => !value || /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(value), "A server name looks like smtp.example.com."),
    port: z.enum(["587", "465", "2525", "25"], "Choose a port.").optional().transform(Number),
    username: optional(254),
    password: optional(500),
    sender: emailField,
});

/** In words an owner can act on. Mail servers answer in code. */
const mailProblem = (error: unknown) => {
    const { code, responseCode, message } = error as { code?: string; responseCode?: number; message?: string };
    if (code === "EAUTH") return "The provider didn't accept the username or password. Google needs an app password, not your normal one.";
    if (code === "EDNS" || code === "ENOTFOUND") return "There's no mail server with that name. Check the spelling.";
    if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET" || code === "ECONNREFUSED") return "The mail server didn't answer. Check the server name, or try another port.";
    if (code === "ETLS") return "The mail server doesn't offer a secure connection on this port. Try port 465.";
    if (code === "EENVELOPE" || responseCode === 550 || responseCode === 553) return "The provider doesn't let you send from this address. Use one that belongs to your account, or verify your domain with them first.";
    return `The mail server refused: ${(message ?? "unknown error").slice(0, 200)}`;
};

async function tryMail(server: MailServer, viewer: Viewer) {
    if (!(await allow("mail-test", viewer.id, 10, 10 * 60_000))) throw new UserError("Too many tries. Wait 10 minutes and try again.");
    try {
        await sendMail({ to: viewer.email, subject: "Crescent OS can send email", lines: ["Your email settings work."] }, server);
    } catch (error) {
        throw new UserError(mailProblem(error));
    }
}

/** Saves nothing until a test email has gone out, so a typing mistake can't stop people from signing in. */
export async function saveMail(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isAdmin);
        if (process.env.SMTP_HOST) throw new UserError("Email is set in your server settings. Change it there.");
        const input = read(mailForm, form);
        const { host, port } = input.provider === "other" ? input : hosts[input.provider];
        if (!host || !port) throw new UserError("Enter the mail server and port.");
        const username = input.provider === "resend" ? "resend" : input.username;
        if ((input.provider !== "other" || username) && !(username && input.password)) throw new UserError("Enter the username and password.");
        const password = username ? (input.provider === "google" ? input.password!.replace(/\s/g, "") : input.password) : null;
        await tryMail({ strict: true, host, port, username, password, from: { name: (await getCompany()).name, address: input.sender } }, viewer);
        const values = { host, port, username, password: password && lock(password), sender: input.sender };
        await db.transaction(async (tx) => {
            await tx.insert(mailSettings).values(values).onConflictDoUpdate({ target: mailSettings.id, set: values });
            await audit(tx, viewer, "Connected email", { host, port, username, sender: input.sender });
        });
        revalidatePath("/", "layout");
        return `Email connected. A test is on its way to ${viewer.email}`;
    });
}

export async function removeMail(): Promise<FormState> {
    return change(isAdmin, async (tx, viewer) => {
        await tx.delete(mailSettings);
        await audit(tx, viewer, "Disconnected email");
        return "Email disconnected";
    });
}

export async function sendTestEmail(): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isAdmin);
        const { server } = await findMail();
        if (!server) throw new UserError("Connect your email first.");
        await tryMail(server, viewer);
        return `Test email sent to ${viewer.email}`;
    });
}
