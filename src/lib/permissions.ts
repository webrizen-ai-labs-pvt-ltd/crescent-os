import type { Company, Document, Employee, Meeting, MeetingNote, OnboardingTask, Task } from "@/db/schema";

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

type WorkRules = Pick<Company, "taskAssigners">;

/** Plans someone's work: gives, changes and removes tasks, and writes down what they're responsible for. */
export const canPlanFor = (viewer: Viewer, id: string, rules: WorkRules) =>
    viewer.id !== id && (isHr(viewer) || viewer.canAssign || (rules.taskAssigners !== "hr" && viewer.reports.has(id)));

/** Everyone can add their own tasks. */
export const canAssignTo = (viewer: Viewer, id: string, rules: WorkRules) => viewer.id === id || rules.taskAssigners === "everyone" || canPlanFor(viewer, id, rules);

/** Whoever can give someone work can see their work, or they couldn't tell whether there is room for more. Managers always see their team's. */
export const canSeeTasks = (viewer: Viewer, id: string, rules: WorkRules) => canSeeWork(viewer, id) || canAssignTo(viewer, id, rules);

/** Whether there is anyone else's work to look at. */
export const hasTeamWork = (viewer: Viewer, rules: WorkRules) => isManager(viewer) || viewer.canAssign || rules.taskAssigners === "everyone";

type TaskOwner = Pick<Task, "employeeId" | "createdBy">;

/** Change what was agreed. People can't quietly rewrite work that someone else gave them. */
export const canChangeTask = (viewer: Viewer, task: TaskOwner, rules: WorkRules) => {
    if (task.employeeId === viewer.id) return isAdmin(viewer) || task.createdBy === viewer.id;
    return canPlanFor(viewer, task.employeeId, rules) || (task.createdBy === viewer.id && canAssignTo(viewer, task.employeeId, rules));
};

/** Say how it's going. */
export const canMoveTask = (viewer: Viewer, task: TaskOwner, rules: WorkRules) => task.employeeId === viewer.id || canChangeTask(viewer, task, rules);

/** Whoever can give someone work can also ask them to a meeting. */
export const canInvite = canAssignTo;

/** Whole departments and the whole company are for people who can give work to anyone. */
export const canInviteAll = (viewer: Viewer, rules: WorkRules) => isHr(viewer) || viewer.canAssign || rules.taskAssigners === "everyone";

export const canStartMeeting = (viewer: Viewer, rules: WorkRules) => canInviteAll(viewer, rules) || (rules.taskAssigners !== "hr" && viewer.reports.size > 0);

export const canUseAudience = (viewer: Viewer, audience: Meeting["audience"], rules: WorkRules) =>
    canInviteAll(viewer, rules) ? audience !== "team" || viewer.reports.size > 0 : canStartMeeting(viewer, rules) && (audience === "team" || audience === "people");

/**
 * Change, skip or stop a meeting, and clean up its notes. Only for someone who is in the meeting:
 * being in it is what lets anyone, HR and admins included, open it at all.
 */
export const canRunMeeting = (viewer: Viewer, meeting: Pick<Meeting, "organiserId">) => meeting.organiserId === viewer.id || isHr(viewer);

export const canRemoveNote = (viewer: Viewer, note: Pick<MeetingNote, "employeeId">, meeting: Pick<Meeting, "organiserId">) => note.employeeId === viewer.id || canRunMeeting(viewer, meeting);
