"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { audienceEnum, departments, type Employee, meetingNotes, meetingPeople, meetings, noteKindEnum, repeatsEnum } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { appUrl } from "@/lib/auth";
import { addDays, formatDate, formatTime, isDate, todayIn } from "@/lib/dates";
import { type FormState, handle, optional, read, required, UserError } from "@/lib/form";
import { type Mail, sendMailQuietly } from "@/lib/mail";
import { isDayOf, meetingFor } from "@/lib/meetings";
import { canInvite, canRemoveNote, canRunMeeting, canStartMeeting, canUseAudience, type Viewer } from "@/lib/permissions";
import { activePeople } from "@/lib/queries";
import { fallsOn, nextOn, repeatText } from "@/lib/schedule";
import { getCompany, requireViewer } from "@/lib/session";
import { allow } from "@/lib/throttle";

const day = z.string().refine(isDate, "Enter a date.");
const longDay = { weekday: "long", day: "numeric", month: "long" } as const;

const meetingForm = z.object({
    title: required("a name", 100),
    audience: z.enum(audienceEnum.enumValues, "Choose who comes."),
    repeats: z.enum(repeatsEnum.enumValues, "Choose how often it happens."),
    startDate: day,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time."),
    minutes: z.coerce.number("Choose how long it takes.").int().min(5, "Choose how long it takes.").max(600, "Choose how long it takes."),
    link: optional(500).refine((value) => !value || /^https?:\/\/[^\s/]+/i.test(value), "A link starts with https://"),
});

/** One email reaches up to this many people, so a company-wide meeting doesn't take minutes to announce. */
const PER_MAIL = 50;

/** People who haven't joined yet find their meetings when they first sign in. */
function tell(viewer: Viewer, people: Employee[], mail: Omit<Mail, "to" | "bcc">) {
    const to = people.filter((person) => person.userId && person.id !== viewer.id).map(({ email }) => email);
    if (to.length) after(async () => {
        if (!(await allow("meeting-mail", viewer.id, 20, 60 * 60_000))) return;
        if (to.length === 1) return sendMailQuietly({ ...mail, to: to[0] });
        for (let start = 0; start < to.length; start += PER_MAIL) await sendMailQuietly({ ...mail, to: viewer.email, bcc: to.slice(start, start + PER_MAIL) });
    });
}

async function load(viewer: Viewer, id: unknown) {
    const found = await meetingFor(viewer, z.uuid().parse(id));
    if (!found) throw new UserError("You're not in this meeting.");
    return found;
}

async function loadToRun(viewer: Viewer, id: unknown) {
    const found = await load(viewer, id);
    if (!canRunMeeting(viewer, found.meeting)) throw new UserError("Only the organiser or HR can change this meeting.");
    return found;
}

export async function saveMeeting(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const company = await getCompany();
        const today = todayIn(company.timezone);
        const input = { ...read(meetingForm, form), showWork: form.get("showWork") === "on" };
        const before = form.get("id") ? await loadToRun(viewer, form.get("id")) : null;
        const old = before?.meeting;
        if (!old && !canStartMeeting(viewer, company)) throw new UserError("You can't set up meetings.");

        const departmentId = input.audience === "department" ? z.uuid("Choose a department.").parse(form.get("departmentId")) : null;
        const sameAudience = old?.audience === input.audience && old.departmentId === departmentId;
        if (!sameAudience && !canUseAudience(viewer, input.audience, company)) throw new UserError("You can't invite this group.");
        if (departmentId && !(await db.$count(departments, eq(departments.id, departmentId)))) throw new UserError("This department no longer exists.");

        const picked = input.audience === "people" ? [...new Set(z.array(z.uuid()).min(1, "Choose at least one person.").max(200, "Pick up to 200 people, or choose a department or everyone.").parse(form.getAll("peopleIds")))] : [];
        const active = new Set((await activePeople()).map(({ id }) => id));
        const already = new Set(before?.people.map(({ id }) => id));
        for (const id of picked) if (!already.has(id) && !(active.has(id) && canInvite(viewer, id, company))) throw new UserError("You can't invite everyone you picked.");

        // The form shows the next date. Leaving it alone keeps the original pattern, such as "the last Friday".
        const keeps = old && old.repeats === input.repeats && input.startDate === (nextOn(old, today, company.workDays) ?? old.startDate);
        if (!keeps && input.startDate < today) throw new UserError("Choose today or a later date.");
        const values = { ...input, departmentId, startDate: keeps ? old.startDate : input.startDate, endDate: keeps ? old.endDate : null };

        const id = await db.transaction(async (tx) => {
            const [{ id }] = old ? await tx.update(meetings).set(values).where(eq(meetings.id, old.id)).returning({ id: meetings.id }) : await tx.insert(meetings).values({ ...values, organiserId: viewer.id }).returning({ id: meetings.id });
            await tx.delete(meetingPeople).where(eq(meetingPeople.meetingId, id));
            if (picked.length) await tx.insert(meetingPeople).values(picked.map((employeeId) => ({ meetingId: id, employeeId })));
            await audit(tx, viewer, `${old ? "Changed" : "Set up"} the meeting ${input.title}`, { audience: input.audience, repeats: input.repeats, time: input.time });
            return id;
        });
        const { meeting, people } = await load(viewer, id);
        const next = nextOn(meeting, today, company.workDays);
        const moved = old && (!keeps || old.time !== meeting.time || old.minutes !== meeting.minutes || old.link !== meeting.link);
        if (next) tell(viewer, moved ? people : people.filter((person) => !already.has(person.id)), {
            subject: moved ? `Changed: ${meeting.title}` : `You're invited to ${meeting.title}`,
            lines: [`${meeting.repeats === "once" ? "" : `${repeatText(meeting)}. `}${old ? "Next one" : "First one"}: ${formatDate(next, longDay)} at ${meeting.time}, ${meeting.minutes} minutes.`, `Organised by ${fullName(viewer)}. Add what you want to talk about before it starts.`],
            action: { label: "Open the meeting", url: `${appUrl.origin}/meetings/${id}` },
        });
        revalidatePath("/", "layout");
        return old ? "Meeting saved" : "Meeting set up and people invited";
    });
}

/** Calls off one date, or puts it back. */
export async function skipMeeting(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const company = await getCompany();
        const { meeting, people } = await loadToRun(viewer, form.get("id"));
        const date = day.parse(form.get("date"));
        if (date < todayIn(company.timezone) || !fallsOn(meeting, date, company.workDays)) throw new UserError("Only a meeting that's still to come can be called off.");
        const off = await db.transaction(async (tx) => {
            const [{ skipped }] = await tx.select({ skipped: meetings.skipped }).from(meetings).where(eq(meetings.id, meeting.id)).for("update");
            const off = !skipped.includes(date);
            await tx.update(meetings).set({ skipped: off ? [...skipped, date] : skipped.filter((one) => one !== date) }).where(eq(meetings.id, meeting.id));
            return off;
        });
        tell(viewer, people, {
            subject: `${off ? "Called off" : "Back on"}: ${meeting.title}, ${formatDate(date, { day: "numeric", month: "long" })}`,
            lines: [off ? `There's no ${meeting.title} on ${formatDate(date, longDay)}.` : `${meeting.title} is on after all: ${formatDate(date, longDay)} at ${meeting.time}.`],
            action: { label: "Open the meeting", url: `${appUrl.origin}/meetings/${meeting.id}` },
        });
        revalidatePath("/", "layout");
        return off ? "Called off" : "Back on";
    });
}

export async function stopMeeting(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const { timezone } = await getCompany();
        const { meeting, people } = await loadToRun(viewer, form.get("id"));
        const today = todayIn(timezone);
        // Today's counts if it has already started.
        const endDate = formatTime(new Date(), timezone) >= meeting.time ? today : addDays(today, -1);
        if (meeting.endDate && meeting.endDate <= endDate) throw new UserError("This meeting has already stopped.");
        await db.transaction(async (tx) => {
            await tx.update(meetings).set({ endDate }).where(eq(meetings.id, meeting.id));
            await audit(tx, viewer, `Stopped the meeting ${meeting.title}`);
        });
        tell(viewer, people, { subject: `Stopped: ${meeting.title}`, lines: [`${meeting.title} won't take place any more. Notes from earlier ones are still there.`], action: { label: "See the notes", url: `${appUrl.origin}/meetings/${meeting.id}` } });
        revalidatePath("/", "layout");
        return "Meeting stopped";
    });
}

const saved = { topic: "Topic added", note: "Note added", decision: "Decision added" } as const;

export async function addNote(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const company = await getCompany();
        const { date, kind, text } = read(z.object({ date: day, kind: z.enum(noteKindEnum.enumValues), text: required("something first", 2000) }), form);
        const { meeting } = await load(viewer, form.get("id"));
        if (!(await isDayOf(meeting, date, company))) throw new UserError("There's no meeting on this date any more.");
        await db.insert(meetingNotes).values({ meetingId: meeting.id, date, kind, text, employeeId: viewer.id });
        revalidatePath("/meetings", "layout");
        return saved[kind];
    });
}

export async function removeNote(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const [note] = await db.select().from(meetingNotes).where(eq(meetingNotes.id, z.uuid().parse(form.get("id"))));
        if (!note) throw new UserError("This is already gone.");
        const { meeting } = await load(viewer, note.meetingId);
        if (!canRemoveNote(viewer, note, meeting)) throw new UserError("Only the person who wrote this or the organiser can remove it.");
        await db.delete(meetingNotes).where(eq(meetingNotes.id, note.id));
        revalidatePath("/meetings", "layout");
        return "Removed";
    });
}
