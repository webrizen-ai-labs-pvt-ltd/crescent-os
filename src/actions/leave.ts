"use server";

import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { employees, holidays, leaveRequests, leaveTypes } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { appUrl } from "@/lib/auth";
import { countWorkingDays, formatRange, isDate, todayIn } from "@/lib/dates";
import { type FormState, handle, optional, read, UserError } from "@/lib/form";
import { sendMailQuietly } from "@/lib/mail";
import { canSignOff } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

const requestForm = z.object({
    typeId: z.uuid("Choose a type of leave."),
    startDate: z.string().refine(isDate, "Enter the first day."),
    endDate: z.string().refine(isDate, "Enter the last day."),
    reason: optional(500),
});

const plural = (days: number) => `${days} working ${days === 1 ? "day" : "days"}`;

export async function requestLeave(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const { workDays } = await getCompany();
        const input = read(requestForm, form);
        if (input.endDate < input.startDate) throw new UserError("The last day can't be before the first day.");
        const year = input.startDate.slice(0, 4);
        if (input.endDate.slice(0, 4) !== year) throw new UserError("Allowances are per calendar year. Send one request for each year.");

        const { days, typeName } = await db.transaction(async (tx) => {
            // Locking the person makes the overlap and allowance checks safe against double submits.
            await tx.select({ id: employees.id }).from(employees).where(eq(employees.id, viewer.id)).for("update");
            const [type] = await tx.select().from(leaveTypes).where(and(eq(leaveTypes.id, input.typeId), eq(leaveTypes.archived, false)));
            if (!type) throw new UserError("Choose a type of leave.");
            const off = await tx.select({ date: holidays.date }).from(holidays).where(and(gte(holidays.date, input.startDate), lte(holidays.date, input.endDate)));
            const days = countWorkingDays(input.startDate, input.endDate, workDays, off.map((h) => h.date));
            if (!days) throw new UserError("Those dates are all days off already.");

            const live = and(eq(leaveRequests.employeeId, viewer.id), inArray(leaveRequests.status, ["pending", "approved"]));
            const [clash] = await tx.select().from(leaveRequests)
                .where(and(live, lte(leaveRequests.startDate, input.endDate), gte(leaveRequests.endDate, input.startDate))).limit(1);
            if (clash) throw new UserError(`This overlaps your request for ${formatRange(clash.startDate, clash.endDate)}.`);

            if (type.daysPerYear !== null) {
                const [{ used }] = await tx.select({ used: sql<number>`coalesce(sum(${leaveRequests.days}), 0)::int` }).from(leaveRequests)
                    .where(and(live, eq(leaveRequests.typeId, type.id), gte(leaveRequests.startDate, `${year}-01-01`), lte(leaveRequests.startDate, `${year}-12-31`)));
                const left = Math.max(0, type.daysPerYear - used);
                if (days > left) throw new UserError(`This needs ${plural(days)}, and you have ${left} left of ${type.name.toLowerCase()} in ${year}.`);
            }
            await tx.insert(leaveRequests).values({ ...input, employeeId: viewer.id, days });
            return { days, typeName: type.name };
        });

        after(async () => {
            // The manager decides. With no manager, HR and admins do.
            const active = eq(employees.status, "active");
            const people = await db.select().from(employees)
                .where(viewer.managerId ? and(active, eq(employees.id, viewer.managerId)) : and(active, inArray(employees.role, ["admin", "hr"])));
            await Promise.all(people.filter((person) => person.id !== viewer.id).map((person) => sendMailQuietly({
                to: person.email,
                subject: `${fullName(viewer)} asked for leave`,
                lines: [`${typeName}, ${formatRange(input.startDate, input.endDate)} (${plural(days)}).`],
                action: { label: "Review request", url: `${appUrl.origin}/leave` },
            })));
        });
        revalidatePath("/", "layout");
        return `Requested ${plural(days)}`;
    });
}

export async function decideLeave(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const input = read(z.object({ id: z.uuid(), decision: z.enum(["approved", "declined"]), note: optional(500) }), form);
        const { request, person } = await db.transaction(async (tx) => {
            const [row] = await tx.select({ request: leaveRequests, person: employees }).from(leaveRequests)
                .innerJoin(employees, eq(employees.id, leaveRequests.employeeId)).where(eq(leaveRequests.id, input.id));
            if (!row || !canSignOff(viewer, row.request.employeeId)) throw new UserError("You can't decide this request.");
            const decided = await tx.update(leaveRequests)
                .set({ status: input.decision, decidedBy: viewer.id, decidedAt: new Date(), decisionNote: input.note })
                .where(and(eq(leaveRequests.id, input.id), eq(leaveRequests.status, "pending"))).returning();
            if (!decided.length) throw new UserError("This request was already decided or cancelled.");
            await audit(tx, viewer, `${input.decision === "approved" ? "Approved" : "Declined"} leave for ${fullName(row.person)}`, {
                from: row.request.startDate, to: row.request.endDate, days: row.request.days,
            });
            return row;
        });
        if (person.id !== viewer.id) {
            after(() => sendMailQuietly({
                to: person.email,
                subject: `Your leave was ${input.decision}`,
                lines: [`${fullName(viewer)} ${input.decision} your leave for ${formatRange(request.startDate, request.endDate)}.`, ...(input.note ? [`Note: ${input.note}`] : [])],
                action: { label: "View your leave", url: `${appUrl.origin}/leave` },
            }));
        }
        revalidatePath("/", "layout");
        return input.decision === "approved" ? "Leave approved" : "Leave declined";
    });
}

export async function cancelLeave(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const { timezone } = await getCompany();
        const id = z.uuid().parse(form.get("id"));
        await db.transaction(async (tx) => {
            const [request] = await tx.select().from(leaveRequests).where(and(eq(leaveRequests.id, id), eq(leaveRequests.employeeId, viewer.id))).for("update");
            if (!request || !["pending", "approved"].includes(request.status)) throw new UserError("This request can't be cancelled any more.");
            if (request.status === "approved" && request.startDate <= todayIn(timezone)) throw new UserError("This leave has already started. Ask your manager or HR.");
            await tx.update(leaveRequests).set({ status: "cancelled" }).where(eq(leaveRequests.id, id));
            await audit(tx, viewer, "Cancelled their own leave", { from: request.startDate, to: request.endDate, was: request.status });
        });
        revalidatePath("/", "layout");
        return "Leave cancelled";
    });
}
