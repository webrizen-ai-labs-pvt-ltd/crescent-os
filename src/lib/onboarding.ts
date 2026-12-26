import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { type Employee, employees, onboardingSteps, onboardingTasks } from "@/db/schema";
import { audit, fullName } from "./audit";
import { addDays } from "./dates";
import { canSeeWork, isTaskFor, type Viewer } from "./permissions";

export const checklist = () => db.select().from(onboardingSteps).orderBy(asc(onboardingSteps.dueDays), asc(onboardingSteps.title));

/** For someone who already started, days count from today, so nothing is late from the first moment. */
export const dueOn = (startDate: string, dueDays: number, today: string) => {
    const due = addDays(startDate > today ? startDate : today, dueDays);
    return due > today ? due : today;
};

/** Copies the checklist to a person. Returns how many steps their manager has. */
export async function giveChecklist(tx: Tx, viewer: Viewer, person: Employee, today: string) {
    const steps = await tx.select().from(onboardingSteps);
    if (!steps.length) return 0;
    await tx.insert(onboardingTasks).values(steps.map(({ id: _, dueDays, ...step }) => ({ ...step, employeeId: person.id, dueDate: dueOn(person.startDate, dueDays, today) })));
    await audit(tx, viewer, `Started onboarding for ${fullName(person)}`);
    return steps.filter((step) => step.owner === "manager").length;
}

export const tasksOf = (employeeId: string) =>
    db.select().from(onboardingTasks).where(eq(onboardingTasks.employeeId, employeeId)).orderBy(asc(onboardingTasks.dueDate), asc(onboardingTasks.title));

/** Open steps waiting on this person, for their own onboarding or someone else's. */
export async function tasksFor(viewer: Viewer) {
    const rows = await db.select({ task: onboardingTasks, person: employees }).from(onboardingTasks)
        .innerJoin(employees, eq(employees.id, onboardingTasks.employeeId))
        .where(and(isNull(onboardingTasks.doneAt), eq(employees.status, "active"))).orderBy(asc(onboardingTasks.dueDate), asc(onboardingTasks.title));
    return rows.filter(({ task, person }) => isTaskFor(viewer, task, person));
}

/** People with steps left, that this viewer may follow. */
export async function peopleOnboarding(viewer: Viewer) {
    const open = db.select({ id: onboardingTasks.employeeId }).from(onboardingTasks).where(isNull(onboardingTasks.doneAt));
    const rows = await db.select({ task: onboardingTasks, person: employees }).from(onboardingTasks)
        .innerJoin(employees, eq(employees.id, onboardingTasks.employeeId))
        .where(and(eq(employees.status, "active"), inArray(employees.id, open))).orderBy(asc(employees.startDate), asc(employees.firstName), asc(onboardingTasks.dueDate));
    const people = new Map<string, { person: Employee; done: number; total: number; next?: (typeof rows)[number]["task"] }>();
    for (const { task, person } of rows) {
        if (person.id === viewer.id || !canSeeWork(viewer, person.id)) continue;
        const entry = people.get(person.id) ?? { person, done: 0, total: 0 };
        entry.total += 1;
        if (task.doneAt) entry.done += 1;
        else entry.next ??= task;
        people.set(person.id, entry);
    }
    return [...people.values()];
}
