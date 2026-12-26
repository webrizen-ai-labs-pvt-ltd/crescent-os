import { finishTask, removeTask, reopenTask } from "@/actions/onboarding";
import { Badge } from "@/components/base/badges/badges";
import type { Employee, OnboardingTask } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { formatDate } from "@/lib/dates";
import { canDoTask, canEditPerson, type Viewer } from "@/lib/permissions";
import { ownerLabel } from "@/lib/questions";
import { ActionButton, FormModal } from "./action-form";
import { FileField } from "./file-field";

const short = { day: "numeric", month: "short" } as const;

/** `showPerson` is for to-do lists that mix several people. */
export function TaskList({ viewer, tasks, today, showPerson }: { viewer: Viewer; tasks: { task: OnboardingTask; person: Employee }[]; today: string; showPerson?: boolean }) {
    return (
        <ul className="divide-y divide-secondary">
            {tasks.map(({ task, person }) => {
                const late = !task.doneAt && task.dueDate < today;
                const about = showPerson ? (person.id === viewer.id ? null : `For ${fullName(person)}`) : task.owner === "person" ? person.firstName : ownerLabel[task.owner];
                return (
                    <li key={task.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0 flex-1 basis-56 text-sm">
                            <p className={task.doneAt ? "text-tertiary line-through" : "font-medium text-primary"}>{task.title}</p>
                            {task.details && !task.doneAt && <p className="text-tertiary">{task.details}</p>}
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-tertiary">
                                {about && <span>{about}</span>}
                                {task.doneAt ? <Badge type="pill-color" size="sm" color="success">Done</Badge> : <Badge type="pill-color" size="sm" color={late ? "error" : "gray"}>{late ? "Was due" : "Due"} {formatDate(task.dueDate, short)}</Badge>}
                            </p>
                        </div>
                        <div className="flex items-center gap-1">
                            {!showPerson && !task.doneAt && canEditPerson(viewer, person) && (
                                <FormModal trigger="Remove" color="tertiary-destructive" danger title="Remove this step?" description={`"${task.title}" is only removed for ${person.firstName}.`} action={removeTask} submit="Remove step"><input type="hidden" name="id" value={task.id} /></FormModal>
                            )}
                            {canDoTask(viewer, task, person) && (task.doneAt
                                ? <ActionButton action={reopenTask} fields={{ id: task.id }} color="tertiary">Reopen</ActionButton>
                                : task.needsFile
                                    ? <FormModal trigger="Upload file" color="secondary" title={task.title} description={person.id === viewer.id ? "Only you and HR can see it." : `Only ${person.firstName} and HR can see it.`} action={finishTask} submit="Upload"><input type="hidden" name="id" value={task.id} /><FileField /></FormModal>
                                    : <ActionButton action={finishTask} fields={{ id: task.id }} color="secondary">Mark as done</ActionButton>)}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
