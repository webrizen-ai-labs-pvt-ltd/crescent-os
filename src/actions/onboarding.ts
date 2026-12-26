"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { employees, onboardingSteps, onboardingTasks, taskOwnerEnum } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { isDate, todayIn } from "@/lib/dates";
import { readUpload, saveDocument } from "@/lib/documents";
import { type FormState, handle, optional, read, required, UserError } from "@/lib/form";
import { tellManager } from "@/lib/onboarding-mail";
import { giveChecklist } from "@/lib/onboarding";
import { canDoTask, canEditPerson, isHr, type Viewer } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

const stepFields = {
    title: required("what needs to be done", 120),
    details: optional(500),
    owner: z.enum(taskOwnerEnum.enumValues, "Choose who does this."),
    needsFile: z.literal("on").optional().transform(Boolean),
};
const stepForm = z.object({ ...stepFields, dueDays: z.coerce.number("Enter a number of days.").int("Use whole days.").min(-90, "Use at most 90 days before.").max(365, "Use at most 365 days after.") });
const taskForm = z.object({ ...stepFields, dueDate: z.string().refine(isDate, "Enter a due date.") });

/** Managers can't open personal documents, so they can't be asked for one either. */
const checkFile = (input: { owner: string; needsFile: boolean }) => {
    if (input.needsFile && input.owner === "manager") throw new UserError("Managers can't see personal documents. Give this step to the new person or HR.");
};

export async function saveStep(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        const input = read(stepForm, form);
        checkFile(input);
        const id = form.get("id");
        await db.transaction(async (tx) => {
            if (id) await tx.update(onboardingSteps).set(input).where(eq(onboardingSteps.id, z.uuid().parse(id)));
            else await tx.insert(onboardingSteps).values(input);
            await audit(tx, viewer, `${id ? "Updated" : "Added"} onboarding step ${input.title}`);
        });
        revalidatePath("/onboarding");
        return "Step saved";
    });
}

export async function removeStep(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        await db.transaction(async (tx) => {
            const [step] = await tx.delete(onboardingSteps).where(eq(onboardingSteps.id, z.uuid().parse(form.get("id")))).returning();
            if (step) await audit(tx, viewer, `Removed onboarding step ${step.title}`);
        });
        revalidatePath("/onboarding");
        return "Step removed";
    });
}

/** Locks the person, so two clicks can't start the same checklist twice. */
async function lockEditable(tx: Tx, viewer: Viewer, id: unknown) {
    const [person] = await tx.select().from(employees).where(eq(employees.id, z.uuid().parse(id))).for("update");
    if (!person || !canEditPerson(viewer, person)) throw new UserError("You can't change this person's record.");
    if (person.status !== "active") throw new UserError("This person has left.");
    return person;
}

export async function startOnboarding(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        const { timezone } = await getCompany();
        const { person, managerSteps } = await db.transaction(async (tx) => {
            const person = await lockEditable(tx, viewer, form.get("id"));
            const [open] = await tx.select().from(onboardingTasks).where(and(eq(onboardingTasks.employeeId, person.id), isNull(onboardingTasks.doneAt))).limit(1);
            if (open) throw new UserError("This person is already being onboarded.");
            const [step] = await tx.select().from(onboardingSteps).limit(1);
            if (!step) throw new UserError("The checklist is empty. Add steps on the Onboarding page first.");
            return { person, managerSteps: await giveChecklist(tx, viewer, person, todayIn(timezone)) };
        });
        tellManager(viewer, person, managerSteps);
        revalidatePath("/", "layout");
        return "Onboarding started";
    });
}

export async function addTask(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        const input = read(taskForm, form);
        checkFile(input);
        await db.transaction(async (tx) => {
            const person = await lockEditable(tx, viewer, form.get("employeeId"));
            await tx.insert(onboardingTasks).values({ ...input, employeeId: person.id });
            await audit(tx, viewer, `Added an onboarding step for ${fullName(person)}`, { title: input.title });
        });
        revalidatePath("/", "layout");
        return "Step added";
    });
}

const loadTask = async (tx: Tx, id: unknown) =>
    (await tx.select({ task: onboardingTasks, person: employees }).from(onboardingTasks).innerJoin(employees, eq(employees.id, onboardingTasks.employeeId))
        .where(eq(onboardingTasks.id, z.uuid().parse(id))).for("update", { of: onboardingTasks }))[0];

export async function removeTask(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer(isHr);
        await db.transaction(async (tx) => {
            const row = await loadTask(tx, form.get("id"));
            if (!row || !canEditPerson(viewer, row.person)) throw new UserError("You can't remove this step.");
            await tx.delete(onboardingTasks).where(eq(onboardingTasks.id, row.task.id));
            await audit(tx, viewer, `Removed an onboarding step for ${fullName(row.person)}`, { title: row.task.title });
        });
        revalidatePath("/", "layout");
        return "Step removed";
    });
}

export async function finishTask(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        await db.transaction(async (tx) => {
            const row = await loadTask(tx, form.get("id"));
            if (!row || !canDoTask(viewer, row.task, row.person)) throw new UserError("You can't finish this step.");
            const { task, person } = row;
            if (task.doneAt) throw new UserError("This step is already done.");
            let documentId: string | null = null;
            if (task.needsFile) {
                const file = await readUpload(viewer, form.get("file"));
                documentId = (await saveDocument(tx, file, { employeeId: person.id, uploadedBy: viewer.id })).id;
                await audit(tx, viewer, `Added a document for ${fullName(person)}`, { step: task.title });
            }
            await tx.update(onboardingTasks).set({ doneAt: new Date(), doneBy: viewer.id, documentId }).where(eq(onboardingTasks.id, task.id));
        });
        revalidatePath("/", "layout");
        return "Step done";
    });
}

/** Undo. An uploaded document stays in the person's file. */
export async function reopenTask(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        await db.transaction(async (tx) => {
            const row = await loadTask(tx, form.get("id"));
            if (!row || !canDoTask(viewer, row.task, row.person)) throw new UserError("You can't reopen this step.");
            await tx.update(onboardingTasks).set({ doneAt: null, doneBy: null, documentId: null }).where(eq(onboardingTasks.id, row.task.id));
        });
        revalidatePath("/", "layout");
        return "Step reopened";
    });
}
