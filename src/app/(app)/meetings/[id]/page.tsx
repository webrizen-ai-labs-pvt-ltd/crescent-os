import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { skipMeeting, stopMeeting } from "@/actions/meetings";
import { saveTask } from "@/actions/work";
import { ActionButton, FormModal } from "@/components/app/action-form";
import { ChatModal } from "@/components/app/chat-form";
import { MeetingChat, Notes } from "@/components/app/meetings";
import { Facts, PageHeader, Section } from "@/components/app/page";
import { WorkList } from "@/components/app/work";
import { Button } from "@/components/base/buttons/button";
import type { Task } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { addDays, formatDate, isDate, todayIn } from "@/lib/dates";
import { isId } from "@/lib/form";
import { actionsOf, AGENDA, agenda, meetingFor, notesOf, writtenDays } from "@/lib/meetings";
import { canAssignTo, canRunMeeting, canSeeTasks } from "@/lib/permissions";
import { activePeople } from "@/lib/queries";
import { taskQuestions } from "@/lib/questions";
import { fallsOn, lastBefore, nextOn, repeatText } from "@/lib/schedule";
import { getCompany, requireViewer } from "@/lib/session";
import { projectNames, withGiver } from "@/lib/work";

export const metadata: Metadata = { title: "Meeting" };

const long = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;
const short = { weekday: "short", day: "numeric", month: "short" } as const;

export default async function MeetingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string | string[] }> }) {
    const viewer = await requireViewer();
    const company = await getCompany();
    const { id } = await params;
    const found = isId(id) ? await meetingFor(viewer, id) : null;
    if (!found) notFound();
    const { meeting, people } = found;
    const { workDays, timezone } = company;
    const today = todayIn(timezone);
    const written = await writtenDays(id);
    const next = nextOn(meeting, today, workDays);
    const asked = (await searchParams).date;
    const date = isDate(asked) && (fallsOn(meeting, asked, workDays) || written.includes(asked)) ? asked : next ?? lastBefore(meeting, addDays(today, 1), workDays) ?? written[0] ?? meeting.startDate;
    const past = date < today;
    const calledOff = meeting.skipped.filter((day) => day >= today && fallsOn(meeting, day, workDays)).sort();
    const off = meeting.skipped.includes(date);

    // Days with notes count even when the meeting has moved to another day since.
    const before = [lastBefore(meeting, date, workDays), written.find((day) => day < date)].filter((day) => day != null).sort().at(-1);
    const after = [nextOn(meeting, addDays(date, 1), workDays), written.findLast((day) => day > date)].filter((day) => day != null).sort()[0];

    const visible = (await activePeople()).filter((person) => canSeeTasks(viewer, person.id, company)).map((person) => person.id);
    const [notes, actions, projects, work] = await Promise.all([
        notesOf(id, date), actionsOf(id, date).then(withGiver), projectNames(visible),
        meeting.showWork && !off && (past || date === next) ? agenda(people.map((person) => person.id), { since: before ?? addDays(date, -7), until: after ?? addDays(date, 7), now: past ? date : null, today, timezone, time: meeting.time }) : null,
    ]);
    const names = new Map(people.map((person) => [person.id, fullName(person)]));
    const who = (task: Task) => names.get(task.employeeId);
    const run = canRunMeeting(viewer, meeting);
    const responsible = people.filter((person) => canAssignTo(viewer, person.id, company)).map((person) => ({ id: person.id, name: person.id === viewer.id ? `${fullName(person)} (you)` : fullName(person) }));
    const shared = { viewer, meeting, date, notes, names, timezone };

    const parts = work ? await Promise.all(([["Stuck", work.stuck, "Start here. What would unblock these?"], ["Late", work.late, "Agree on a new date, or drop them."], ["Done since last time", work.done], ["Due next", work.next]] as const)
        .map(async ([title, part, description]) => ({ title, description, total: part?.total ?? 0, tasks: part ? await withGiver(part.list) : [] }))) : [];
    const shown = parts.filter(({ tasks }) => tasks.length);

    return (
        <>
            <PageHeader title={meeting.title} description={`${formatDate(date, long)} at ${meeting.time}, ${meeting.minutes} minutes`}>
                {meeting.link && !past && !off && <Button href={meeting.link} target="_blank" rel="noopener noreferrer" size="sm">Join the call</Button>}
                {next && <Button href={`/meetings/${id}/calendar`} download size="sm" color="secondary">Add to calendar</Button>}
                {before && <Button href={`/meetings/${id}?date=${before}`} size="sm" color="secondary">Previous, {formatDate(before, { day: "numeric", month: "short" })}</Button>}
                {after && <Button href={`/meetings/${id}?date=${after}`} size="sm" color="secondary">Next, {formatDate(after, { day: "numeric", month: "short" })}</Button>}
            </PageHeader>
            {off && <Notice>This one is called off.</Notice>}
            {!next && !off && <Notice>This meeting is finished. You can still read and add notes.</Notice>}
            <div className="grid items-start gap-7 xl:grid-cols-[1.4fr_1fr]">
                <div className="flex min-w-0 flex-col gap-7">
                    <Notes {...shared} kind="topic" title="To talk about" description={past ? undefined : "Add challenges, ideas and questions before the meeting."} label="Add topic" placeholder="What should we talk about?" />
                    {shown.map(({ title, description, total, tasks }) => (
                        <Section key={title} title={title} description={total > AGENDA ? `The first ${AGENDA} of ${total}.` : past ? undefined : description}>
                            <WorkList viewer={viewer} rules={company} tasks={tasks} today={today} who={who} />
                        </Section>
                    ))}
                    {meeting.showWork && !off && !shown.length && (
                        <p className="pane px-6 py-10 text-center text-md text-tertiary">{past ? "No tasks were finished before this meeting." : date === next ? "No tasks yet. Once people have work planned, it shows up here by itself." : `Tasks show up here once the meeting on ${formatDate(next ?? date, short)} is over.`}</p>
                    )}
                </div>
                <div className="flex min-w-0 flex-col gap-7">
                    <Section title="Action points" description="They become tasks with a person and a date." action={(
                        <ChatModal trigger="Add" title="Add an action point" action={saveTask} submit="Add action point" fixed={{ meetingId: id, meetingDate: date }} intro="Who does what, and by when?"
                            questions={taskQuestions({ people: responsible, projects, due: after && after > today ? after : addDays(today, 7) })} />
                    )}>
                        {actions.length ? <WorkList viewer={viewer} rules={company} tasks={actions} today={today} projects={projects} who={who} /> : <p className="text-sm text-tertiary">None yet.</p>}
                    </Section>
                    <Notes {...shared} kind="decision" title="Decisions" label="Add decision" placeholder="What did we agree?" />
                    <Notes {...shared} kind="note" title="Notes" label="Add note" placeholder="Anything worth remembering" />
                    <Section title="About this meeting" action={run && <MeetingChat viewer={viewer} company={company} today={today} edit={found} />}>
                        <Facts items={[
                            ["Repeats", repeatText(meeting)], ["Organiser", names.get(meeting.organiserId)],
                            ["Tasks in the agenda", meeting.showWork ? "Yes, everyone here sees them" : "No"],
                            [`${people.length} ${people.length === 1 ? "person" : "people"}`, <span key="p">{people.slice(0, 12).map(fullName).join(", ")}{people.length > 12 && ` and ${people.length - 12} more`}</span>],
                        ]} />
                        {calledOff.length > 0 && (
                            <ul className="mt-6 divide-y divide-secondary rounded-2xl well px-4">
                                {calledOff.map((day) => <li key={day} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm text-secondary">{formatDate(day, short)} is called off{run && <ActionButton action={skipMeeting} fields={{ id, date: day }} color="secondary">Put it back</ActionButton>}</li>)}
                            </ul>
                        )}
                        {run && next && (
                            <div className="mt-6 flex flex-wrap gap-2">
                                {!off && !past && meeting.repeats !== "once" && <ActionButton action={skipMeeting} fields={{ id, date }} color="secondary">Skip {formatDate(date, { day: "numeric", month: "short" })}</ActionButton>}
                                <FormModal trigger={meeting.repeats === "once" ? "Cancel meeting" : "Stop meeting"} color="secondary-destructive" danger title={meeting.repeats === "once" ? "Cancel this meeting?" : "Stop this meeting for good?"} description="Everyone in it gets an email. Notes and action points stay." action={stopMeeting} submit={meeting.repeats === "once" ? "Cancel meeting" : "Stop meeting"}><input type="hidden" name="id" value={id} /></FormModal>
                            </div>
                        )}
                    </Section>
                </div>
            </div>
        </>
    );
}

const Notice = ({ children }: { children: ReactNode }) => <p className="rounded-2xl bg-warning-primary px-5 py-3 text-sm font-medium text-warning-primary">{children}</p>;
