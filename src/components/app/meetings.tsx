import { addNote, removeNote, saveMeeting } from "@/actions/meetings";
import { TextArea } from "@/components/base/textarea/textarea";
import { audienceEnum, type Company, type Employee, type Meeting, type MeetingNote } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { formatStamp } from "@/lib/dates";
import { canInvite, canRemoveNote, canUseAudience, type Viewer } from "@/lib/permissions";
import { activePeople, allDepartments } from "@/lib/queries";
import { meetingAnswers, meetingQuestions } from "@/lib/questions";
import { nextOn } from "@/lib/schedule";
import { ActionButton, ActionForm, SubmitButton } from "./action-form";
import { ChatModal } from "./chat-form";
import { Section } from "./page";

/** Sets up a meeting, or changes one when `edit` is given. */
export async function MeetingChat({ viewer, company, today, edit }: { viewer: Viewer; company: Company; today: string; edit?: { meeting: Meeting; people: Employee[] } }) {
    const [people, departments] = await Promise.all([activePeople(), allDepartments()]);
    const meeting = edit?.meeting;
    const inIt = new Set(edit?.people.map(({ id }) => id));
    const picked = meeting?.audience === "people" ? [...inIt].filter((id) => id !== meeting.organiserId) : [];
    const audiences = audienceEnum.enumValues.filter((one) => (one === meeting?.audience || canUseAudience(viewer, one, company)) && (one !== "department" || departments.length > 0));
    const organiser = edit?.people.find(({ id }) => id === meeting!.organiserId);
    return (
        <ChatModal trigger={meeting ? "Edit" : "Set up a meeting"} color={meeting ? "secondary" : undefined} title={meeting ? "Edit meeting" : "Set up a meeting"} action={saveMeeting} submit={meeting ? "Save changes" : "Set up and invite"}
            fixed={meeting && { id: meeting.id }} known={meeting && meetingAnswers(meeting, picked, nextOn(meeting, today, company.workDays))}
            intro={meeting ? "Tap anything to change it. If the time changes, everyone gets an email." : "One time or every week, for two people or the whole company."}
            questions={meetingQuestions({
                audiences, departments, start: today, organiser: organiser && organiser.id !== viewer.id ? organiser.firstName : undefined,
                people: people.filter(({ id }) => id !== (meeting?.organiserId ?? viewer.id) && (inIt.has(id) || canInvite(viewer, id, company))).map((person) => ({ id: person.id, name: fullName(person) })),
            }).map((question) => (meeting && question.name === "startDate" ? { ...question, label: "Next one", ask: "When is the next one?" } : question))} />
    );
}

export function Notes({ viewer, meeting, date, kind, notes, names, timezone, title, description, label, placeholder }: {
    viewer: Viewer; meeting: Meeting; date: string; kind: MeetingNote["kind"]; notes: MeetingNote[]; names: Map<string, string>; timezone: string; title: string; description?: string; label: string; placeholder: string;
}) {
    const mine = notes.filter((note) => note.kind === kind);
    return (
        <Section title={title} description={description}>
            {mine.length > 0 && (
                <ul className="mb-5 divide-y divide-secondary">
                    {mine.map((note) => (
                        <li key={note.id} className="flex items-start justify-between gap-4 py-3 first:pt-0">
                            <div className="min-w-0"><p className="max-w-[75ch] text-md break-words whitespace-pre-line text-primary">{note.text}</p><p className="mt-0.5 text-sm text-tertiary">{names.get(note.employeeId ?? "") ?? "Someone who left"}, {formatStamp(note.createdAt, timezone)}</p></div>
                            {canRemoveNote(viewer, note, meeting) && <ActionButton action={removeNote} fields={{ id: note.id }} color="tertiary">Remove</ActionButton>}
                        </li>
                    ))}
                </ul>
            )}
            <ActionForm action={addNote} resetOnDone className="flex flex-col items-start gap-3">
                <input type="hidden" name="id" value={meeting.id} /><input type="hidden" name="date" value={date} /><input type="hidden" name="kind" value={kind} />
                <TextArea aria-label={label} name="text" rows={2} maxLength={2000} isRequired placeholder={placeholder} className="w-full" />
                <SubmitButton color="secondary">{label}</SubmitButton>
            </ActionForm>
        </Section>
    );
}
