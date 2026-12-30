import { moveTask, removeTask, saveTask } from "@/actions/work";
import { Badge, BadgeWithDot } from "@/components/base/badges/badges";
import { TextArea } from "@/components/base/textarea/textarea";
import type { Task } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { canChangeTask, canMoveTask, type Viewer } from "@/lib/permissions";
import { taskAnswers, taskQuestions } from "@/lib/questions";
import type { PlannedTask } from "@/lib/work";
import { ActionButton, FormModal } from "./action-form";
import { ChatModal } from "./chat-form";

const short = { weekday: "short", day: "numeric", month: "short" } as const;
const look = { todo: ["gray", "To do"], doing: ["blue", "Doing"], stuck: ["warning", "Stuck"], done: ["success", "Done"] } as const;

type Rules = Parameters<typeof canChangeTask>[2];

const Move = ({ task, to, children, color }: { task: Task; to: Task["status"]; children: string; color: "secondary" | "tertiary" }) => (
    <ActionButton action={moveTask} fields={{ id: task.id, status: to }} color={color}>{children}</ActionButton>
);

/** `projects` turns on editing. Without it the list only lets people say how it's going. */
export function WorkList({ viewer, rules, tasks, today, projects, who }: {
    viewer: Viewer; rules: Rules; tasks: PlannedTask[]; today: string; projects?: string[]; who?: (task: Task) => string | undefined;
}) {
    return (
        <ul className="divide-y divide-secondary">
            {tasks.map((task) => {
                const { status } = task;
                const late = status !== "done" && task.dueDate < today;
                const person = who?.(task);
                return (
                    <li key={task.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
                        <div className="min-w-0 flex-1 basis-72 text-sm">
                            <p className={status === "done" ? "text-md text-tertiary line-through" : "text-md font-medium break-words text-primary"}>{task.title}</p>
                            {task.deliverable && status !== "done" && <p className="mt-0.5 max-w-[70ch] break-words whitespace-pre-line text-tertiary"><span className="font-medium text-secondary">Done when:</span> {task.deliverable}</p>}
                            {task.stuckReason && <p className="mt-2 max-w-[70ch] rounded-2xl bg-warning-primary px-4 py-2.5 break-words whitespace-pre-line text-warning-primary"><span className="font-medium">In the way:</span> {task.stuckReason}</p>}
                            <p className="mt-2 flex flex-wrap items-center gap-2 text-tertiary">
                                <BadgeWithDot type="pill-color" size="sm" color={look[status][0]}>{look[status][1]}</BadgeWithDot>
                                {status !== "done" && <Badge type="pill-color" size="sm" color={late ? "error" : "gray"}>{late ? "Was due" : "Due"} {formatDate(task.dueDate, short)}</Badge>}
                                {task.project && <Badge type="pill-color" size="sm" color="gray">{task.project}</Badge>}
                                {person && <span>{person}</span>}
                                {task.by && <span>From {task.by}</span>}
                                {task.link && <a href={task.link} target="_blank" rel="noopener noreferrer" className="font-medium text-secondary underline underline-offset-3 outline-focus-ring focus-visible:outline-2">Open link<span className="sr-only"> for {task.title}, in a new tab</span></a>}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                            {projects && canChangeTask(viewer, task, rules) && (
                                <>
                                    {status !== "done" && <ChatModal trigger="Edit" color="tertiary" title="Edit task" action={saveTask} submit="Save changes" fixed={{ id: task.id }} known={taskAnswers(task)} intro="Tap anything to change it."
                                        questions={taskQuestions({ own: task.employeeId === viewer.id, projects })} />}
                                    <FormModal trigger="Remove" color="tertiary-destructive" danger title="Remove this task?" description={`"${task.title}" is gone for good. If it's finished, mark it as done instead.`} action={removeTask} submit="Remove task"><input type="hidden" name="id" value={task.id} /></FormModal>
                                </>
                            )}
                            {canMoveTask(viewer, task, rules) && (status === "done" ? <Move task={task} to="doing" color="tertiary">Reopen</Move> : (
                                <>
                                    {status !== "stuck" && (
                                        <FormModal trigger={task.employeeId === viewer.id ? "I'm stuck" : "Mark as stuck"} color="tertiary" title="What's in the way?" description="Whoever gave this task, or the manager, gets an email so they can help." action={moveTask} submit="Ask for help">
                                            <input type="hidden" name="id" value={task.id} /><input type="hidden" name="status" value="stuck" />
                                            <TextArea label="What do you need?" name="reason" rows={3} maxLength={300} isRequired />
                                        </FormModal>
                                    )}
                                    {status !== "doing" && <Move task={task} to="doing" color="tertiary">{status === "stuck" ? "Not stuck any more" : "Start"}</Move>}
                                    <Move task={task} to="done" color="secondary">Done</Move>
                                </>
                            ))}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
