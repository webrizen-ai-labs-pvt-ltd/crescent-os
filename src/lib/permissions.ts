import type { Document, Employee, OnboardingTask } from "@/db/schema";

/**
 * Every access rule lives here. Pages and actions call these; they never compare roles themselves.
 * `reports` holds the ids of everyone below the viewer, directly or through other managers.
 */
export type Viewer = Employee & { reports: ReadonlySet<string> };
type Target = Pick<Employee, "id" | "role">;

export const isAdmin = (viewer: Viewer) => viewer.role === "admin";
export const isHr = (viewer: Viewer) => viewer.role === "admin" || viewer.role === "hr";
export const isManager = (viewer: Viewer) => isHr(viewer) || viewer.reports.size > 0;

/** Contact details at home, emergency contact and similar. */
export const canSeePrivate = (viewer: Viewer, target: Target) => viewer.id === target.id || isHr(viewer);

/** Attendance and leave. */
export const canSeeWork = (viewer: Viewer, id: string) => viewer.id === id || isHr(viewer) || viewer.reports.has(id);

/** Edit the record, invite, mark as left. HR can't touch admins, or it could take over their accounts. */
export const canEditPerson = (viewer: Viewer, target: Target) => isAdmin(viewer) || (isHr(viewer) && target.role !== "admin");

/** Approve leave and correct attendance. Nobody signs off their own, except admins, who may have nobody above them. */
export const canSignOff = (viewer: Viewer, id: string) => isAdmin(viewer) || (viewer.id !== id && (isHr(viewer) || viewer.reports.has(id)));

type DocumentAccess = Pick<Document, "employeeId" | "hrOnly" | "uploadedBy">;

/** Company documents are for everyone. Personal ones are for the person and HR, never for managers. */
export const canSeeDocument = (viewer: Viewer, document: DocumentAccess) =>
    document.employeeId === null || (document.employeeId === viewer.id ? !document.hrOnly : isHr(viewer));

/** Add to someone's documents. People can add to their own. */
export const canAddDocument = (viewer: Viewer, target: Target) => viewer.id === target.id || canEditPerson(viewer, target);

/** `target` is null for company documents. In their own file, people can only remove what they added. */
export const canRemoveDocument = (viewer: Viewer, document: DocumentAccess, target: Target | null) => {
    if (!target) return isHr(viewer);
    if (!canSeeDocument(viewer, document)) return false;
    return viewer.id === target.id ? isAdmin(viewer) || document.uploadedBy === viewer.id : canEditPerson(viewer, target);
};

type Starter = Target & Pick<Employee, "managerId">;
type TaskAccess = Pick<OnboardingTask, "owner">;

/** Tick off an onboarding step. HR can do it for anyone they can edit. */
export const canDoTask = (viewer: Viewer, task: TaskAccess, person: Starter) =>
    canEditPerson(viewer, person) || (task.owner === "person" && viewer.id === person.id) || (task.owner === "manager" && viewer.id === person.managerId);

/** Whether a step shows up in someone's own to-do list. HR picks up manager steps when there is no manager. */
export const isTaskFor = (viewer: Viewer, task: TaskAccess, person: Starter) => {
    if (task.owner === "person") return viewer.id === person.id;
    if (task.owner === "manager" && person.managerId) return viewer.id === person.managerId;
    return canEditPerson(viewer, person);
};
