"use server";

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { company, employees, invites, leaveTypes, user } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { auth, signInDirectly } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { emailField, type FormState, handle, read, required, UserError } from "@/lib/form";
import { hashToken } from "@/lib/invites";
import { allow } from "@/lib/throttle";

const digest = (value: string) => createHash("sha256").update(value).digest();

const setupForm = z.object({
    token: required("the setup token", 500),
    companyName: required("your company name"),
    timezone: z.string().refine((zone) => Intl.supportedValuesOf("timeZone").includes(zone) || zone === "UTC", "Choose a time zone from the list."),
    firstName: required("your first name", 60),
    lastName: required("your last name", 60),
    jobTitle: required("your job title"),
    email: emailField,
});

export async function setUpCompany(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        if (!(await allow("setup", "", 10, 15 * 60_000))) throw new UserError("Too many attempts. Wait 15 minutes and try again.");
        const input = read(setupForm, form);
        if (!timingSafeEqual(digest(input.token), digest(process.env.SETUP_TOKEN ?? randomBytes(32).toString("hex")))) {
            throw new UserError("That setup token doesn't match SETUP_TOKEN in your server settings.");
        }
        await db.transaction(async (tx) => {
            const created = await tx.insert(company).values({ name: input.companyName, timezone: input.timezone }).onConflictDoNothing().returning();
            if (!created.length) throw new UserError("This installation is already set up. Go to the sign-in page.");
            const userId = randomUUID();
            await tx.insert(user).values({ id: userId, name: `${input.firstName} ${input.lastName}`, email: input.email });
            const [admin] = await tx.insert(employees).values({
                userId, role: "admin", firstName: input.firstName, lastName: input.lastName, email: input.email,
                jobTitle: input.jobTitle, startDate: todayIn(input.timezone),
            }).returning();
            await tx.insert(leaveTypes).values([
                { name: "Annual leave", daysPerYear: 20 },
                { name: "Sick leave", daysPerYear: 10 },
                { name: "Unpaid leave", daysPerYear: null },
            ]);
            await audit(tx, admin, `Set up ${input.companyName}`);
        });
        await signInDirectly(input.email);
        redirect("/welcome");
    });
}

export async function acceptInvite(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const token = z.string().max(200).parse(form.get("token"));
        const person = await db.transaction(async (tx) => {
            const [invite] = await tx.delete(invites)
                .where(and(eq(invites.tokenHash, hashToken(token)), gt(invites.expiresAt, new Date()))).returning();
            if (!invite) throw new UserError("This invite has expired or was already used. Sign in with your email, or ask HR for a new invite.");
            const [found] = await tx.select().from(employees).where(and(eq(employees.id, invite.employeeId), eq(employees.status, "active")));
            if (!found) throw new UserError("This invite is no longer valid. Ask HR for a new one.");
            await audit(tx, found, `${fullName(found)} accepted their invite`);
            return found;
        });
        await signInDirectly(person.email);
        redirect("/welcome");
    });
}

/** The emailed link opens a page with a button, because mail scanners open links and would use it up. */
export async function openSignInLink(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const token = z.string().max(200).parse(form.get("token"));
        try {
            await auth.api.magicLinkVerify({ query: { token }, headers: await headers() });
        } catch {
            throw new UserError("This link has expired or was already used. Ask for a new one on the sign-in page.");
        }
        redirect("/");
    });
}

export async function signOut() {
    await auth.api.signOut({ headers: await headers() });
    redirect("/login");
}
