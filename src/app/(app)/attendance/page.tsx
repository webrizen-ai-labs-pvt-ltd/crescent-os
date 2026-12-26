import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deleteEntry, saveEntry } from "@/actions/attendance";
import { FormModal } from "@/components/app/action-form";
import { ChatModal } from "@/components/app/chat-form";
import { DataTable } from "@/components/app/data-table";
import { PageHeader } from "@/components/app/page";
import { Week } from "@/components/app/week";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { fullName } from "@/lib/audit";
import { addDays, formatDate, formatDuration, formatRange, formatTime, isDate, todayIn, weekStart } from "@/lib/dates";
import { canSeeWork, canSignOff, isHr } from "@/lib/permissions";
import { timeQuestions } from "@/lib/questions";
import { activePeople, entriesBetween } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const viewer = await requireViewer();
    const params = await searchParams;
    const { timezone, hoursPerDay } = await getCompany();
    const today = todayIn(timezone);
    const monday = weekStart(isDate(params.week) ? params.week : today);
    const sunday = addDays(monday, 6);
    const people = (await activePeople()).filter((person) => canSeeWork(viewer, person.id));
    const person = typeof params.person === "string" ? people.find((p) => p.id === params.person) : people.find((p) => p.id === viewer.id);
    if (!person) notFound();
    const entries = await entriesBetween(person.id, monday, sunday, timezone);
    const signOff = canSignOff(viewer, person.id);
    const own = person.id === viewer.id;
    const worked = (list: typeof entries) => list.reduce((sum, entry) => sum + entry.worked, 0);
    const rested = (list: typeof entries) => list.reduce((sum, entry) => sum + (entry.kind === "break" ? entry.seconds : 0), 0);
    const link = (week: string) => `/attendance?week=${week}${own ? "" : `&person=${person.id}`}`;
    const days = Array.from({ length: 7 }, (_, index) => {
        const day = addDays(monday, index);
        const list = entries.filter((entry) => entry.day === day);
        return { day, seconds: worked(list), rest: rested(list) };
    });

    return (
        <>
            <PageHeader title={own ? "Your attendance" : `${fullName(person)}'s attendance`} description={formatRange(monday, sunday)}>
                <Button href={link(addDays(monday, -7))} size="sm" color="secondary">Previous week</Button>
                {sunday < today && <Button href={link(addDays(monday, 7))} size="sm" color="secondary">Next week</Button>}
                {signOff && <ChatModal trigger="Add time" title={`Add time for ${fullName(person)}`} action={saveEntry} submit="Save time" fixed={{ employeeId: person.id }}
                    intro={`Let's add the missing time. Times are in ${timezone.replaceAll("_", " ")}.`} questions={timeQuestions(today < sunday ? today : monday)} />}
            </PageHeader>

            {people.length > 1 && (
                <form className="flex items-end gap-3">
                    <input type="hidden" name="week" value={monday} />
                    <NativeSelect key={person.id} label="Person" name="person" defaultValue={person.id} className="max-w-72" options={people.map((p) => ({ label: p.id === viewer.id ? `${fullName(p)} (you)` : fullName(p), value: p.id }))} />
                    <Button type="submit" size="md" color="secondary">Show</Button>
                </form>
            )}

            <section aria-label="Week at a glance" className="grid gap-8 pane p-6 sm:p-8 lg:grid-cols-[auto_1fr] lg:gap-14">
                <div>
                    <h2 className="text-md font-medium text-secondary">Worked this week</h2>
                    <p className="mt-1 text-display-lg font-semibold tracking-[-0.05em] text-primary">{formatDuration(worked(entries))}</p>
                    {rested(entries) > 0 && <p className="mt-2 text-md text-tertiary">{formatDuration(rested(entries))} on breaks</p>}
                </div>
                <Week days={days} today={today} hoursPerDay={hoursPerDay} />
            </section>

            <DataTable title="Entries" columns={["Day", "Type", "Time", "Length", "Note", ...(signOff ? [""] : [])]} empty="No time recorded this week."
                rows={entries.map((entry) => ({
                    id: entry.id,
                    cells: [
                        <span key="d" className="font-medium text-primary">{formatDate(entry.day, { weekday: "short", day: "numeric", month: "short" })}</span>,
                        entry.kind === "break" ? <Badge key="k" type="pill-color" size="sm" color="warning">{entry.paid ? "Paid break" : "Break"}</Badge> : "Work",
                        `${formatTime(entry.startedAt, timezone)} to ${entry.endedAt ? formatTime(entry.endedAt, timezone) : "now"}`,
                        <span key="w" className="flex items-center gap-2 tabular-nums">{formatDuration(entry.seconds)}{entry.seconds > 16 * 3600 && <Badge type="pill-color" size="sm" color="warning">Check this</Badge>}</span>,
                        entry.note ?? "",
                        ...(signOff ? [
                            <span key="a" className="flex justify-end gap-1">
                                <ChatModal trigger="Correct" color="tertiary" title="Correct this entry" action={saveEntry} submit="Save time" fixed={{ employeeId: person.id, entryId: entry.id }}
                                    intro="Tap what's wrong, then tell me why it changed." questions={timeQuestions(entry.day)}
                                    known={{ kind: entry.kind, date: entry.day, start: formatTime(entry.startedAt, timezone), end: formatTime(entry.endedAt ?? new Date(), timezone) }} />
                                <FormModal trigger="Remove" color="tertiary-destructive" danger title="Remove this entry?" description="The audit log keeps a record of it." action={deleteEntry} submit="Remove entry">
                                    <input type="hidden" name="entryId" value={entry.id} />
                                </FormModal>
                            </span>,
                        ] : []),
                    ],
                }))} />

            {isHr(viewer) && (
                <form action="/attendance/export" className="flex flex-col gap-3 pane p-6 sm:flex-row sm:items-end">
                    <Input label="Export from" name="from" type="date" isRequired defaultValue={`${today.slice(0, 8)}01`} className="sm:max-w-48" />
                    <Input label="To" name="to" type="date" isRequired defaultValue={today} className="sm:max-w-48" />
                    <Button type="submit" size="md" color="secondary">Download CSV</Button>
                </form>
            )}
        </>
    );
}
