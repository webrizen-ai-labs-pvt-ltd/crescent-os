import type { Employee } from "@/db/schema";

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
