import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deleteEntry, saveEntry } from "@/actions/attendance";
import { FormModal } from "@/components/app/action-form";
import { DataTable } from "@/components/app/data-table";
import { DayRing } from "@/components/app/logo";
import { PageHeader } from "@/components/app/page";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { fullName } from "@/lib/audit";
import { addDays, formatDate, formatDuration, formatRange, formatTime, isDate, todayIn, weekStart } from "@/lib/dates";
import { canSeeWork, canSignOff, isHr } from "@/lib/permissions";
import { activePeople, entriesBetween } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";
import { cx } from "@/utils/cx";

export const metadata: Metadata = { title: "Attendance" };

const EntryFields = ({ employeeId, date, entry }: { employeeId: string; date: string; entry?: { id: string; start: string; end: string } }) => (
    <>
        <input type="hidden" name="employeeId" value={employeeId} />
        {entry && <input type="hidden" name="entryId" value={entry.id} />}
        <Input label="Date" name="date" type="date" isRequired defaultValue={date} />
        <div className="grid grid-cols-2 gap-4">
            <Input label="Start" name="start" type="time" isRequired defaultValue={entry?.start ?? "09:00"} />
            <Input label="End" name="end" type="time" isRequired defaultValue={entry?.end ?? "17:00"} />
        </div>
        <Input label="Reason" name="note" isRequired placeholder="Forgot to clock out" />
    </>
);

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
    const total = entries.reduce((sum, entry) => sum + entry.seconds, 0);
    const link = (week: string) => `/attendance?week=${week}${own ? "" : `&person=${person.id}`}`;
    const days = Array.from({ length: 7 }, (_, index) => {
        const day = addDays(monday, index);
        return { day, seconds: entries.filter((entry) => entry.day === day).reduce((sum, entry) => sum + entry.seconds, 0) };
    });

    return (
        <>
            <PageHeader title={own ? "Your attendance" : `${fullName(person)}'s attendance`} description={formatRange(monday, sunday)}>
                <Button href={link(addDays(monday, -7))} size="sm" color="secondary">Previous week</Button>
                {sunday < today && <Button href={link(addDays(monday, 7))} size="sm" color="secondary">Next week</Button>}
                {signOff && <FormModal trigger="Add time" title={`Add time for ${fullName(person)}`} action={saveEntry} submit="Save time"
                    description={`Times are in ${timezone.replaceAll("_", " ")}. An end before the start counts as the next day.`}><EntryFields employeeId={person.id} date={today < sunday ? today : monday} /></FormModal>}
            </PageHeader>

            {people.length > 1 && (
                <form className="flex items-end gap-3">
                    <input type="hidden" name="week" value={monday} />
                    <NativeSelect key={person.id} label="Person" name="person" defaultValue={person.id} className="max-w-72" options={people.map((p) => ({ label: p.id === viewer.id ? `${fullName(p)} (you)` : fullName(p), value: p.id }))} />
                    <Button type="submit" size="md" color="secondary">Show</Button>
                </form>
            )}

            <section aria-label="Week at a glance" className="rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                <ol className="grid grid-cols-4 gap-y-6 sm:grid-cols-7">
                    {days.map(({ day, seconds }) => (
                        <li key={day} aria-current={day === today ? "date" : undefined} className="flex flex-col items-center gap-2">
                            <span className={cx("text-sm", day === today ? "font-semibold text-brand-secondary" : "text-tertiary")}>{formatDate(day, { weekday: "short", day: "numeric" })}</span>
                            <DayRing small done={seconds / (hoursPerDay * 3600)} className="size-12" />
                            <span className="text-sm font-medium text-secondary tabular-nums">{formatDuration(seconds)}</span>
                        </li>
                    ))}
                </ol>
                <p className="mt-6 border-t border-secondary pt-4 text-sm text-tertiary">Total <strong className="font-semibold text-primary tabular-nums">{formatDuration(total)}</strong></p>
            </section>

            <DataTable title="Entries" columns={["Day", "Time", "Worked", "Note", ...(signOff ? [""] : [])]} empty="No time recorded this week."
                rows={entries.map((entry) => ({
                    id: entry.id,
                    cells: [
                        <span key="d" className="font-medium text-primary">{formatDate(entry.day, { weekday: "short", day: "numeric", month: "short" })}</span>,
                        `${formatTime(entry.startedAt, timezone)} to ${entry.endedAt ? formatTime(entry.endedAt, timezone) : "now"}`,
                        <span key="w" className="flex items-center gap-2 tabular-nums">{formatDuration(entry.seconds)}{entry.seconds > 16 * 3600 && <Badge type="pill-color" size="sm" color="warning">Check this</Badge>}</span>,
                        entry.note ?? "",
                        ...(signOff ? [
                            <span key="a" className="flex justify-end gap-1">
                                <FormModal trigger="Correct" color="tertiary" title="Correct this entry" action={saveEntry} submit="Save time">
                                    <EntryFields employeeId={person.id} date={entry.day} entry={{ id: entry.id, start: formatTime(entry.startedAt, timezone), end: formatTime(entry.endedAt ?? new Date(), timezone) }} />
                                </FormModal>
                                <FormModal trigger="Remove" color="tertiary-destructive" danger title="Remove this entry?" description="The audit log keeps a record of it." action={deleteEntry} submit="Remove entry">
                                    <input type="hidden" name="entryId" value={entry.id} />
                                </FormModal>
                            </span>,
                        ] : []),
                    ],
                }))} />

            {isHr(viewer) && (
                <form action="/attendance/export" className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <Input label="Export from" name="from" type="date" isRequired defaultValue={`${today.slice(0, 8)}01`} className="sm:max-w-48" />
                    <Input label="To" name="to" type="date" isRequired defaultValue={today} className="sm:max-w-48" />
                    <Button type="submit" size="md" color="secondary">Download CSV</Button>
                </form>
            )}
        </>
    );
}
