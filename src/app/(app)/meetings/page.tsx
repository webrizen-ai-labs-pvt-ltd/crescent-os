import type { Metadata } from "next";
import { Face } from "@/components/app/face";
import { Link } from "@/components/app/link";
import { MeetingChat } from "@/components/app/meetings";
import { PageHeader, Section } from "@/components/app/page";
import { Badge } from "@/components/base/badges/badges";
import { formatDate, todayIn } from "@/lib/dates";
import { meetingsOf } from "@/lib/meetings";
import { canStartMeeting } from "@/lib/permissions";
import { lastBefore, nextOn, repeatText } from "@/lib/schedule";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Meetings" };

export default async function MeetingsPage() {
    const viewer = await requireViewer();
    const company = await getCompany();
    const today = todayIn(company.timezone);
    const all = (await meetingsOf(viewer.id)).map((one) => ({ ...one, next: nextOn(one.meeting, today, company.workDays) }));
    const coming = all.filter(({ next }) => next).sort((a, b) => `${a.next}${a.meeting.time}`.localeCompare(`${b.next}${b.meeting.time}`));
    const over = all.filter(({ next }) => !next).map((one) => ({ ...one, last: lastBefore(one.meeting, today, company.workDays) ?? one.meeting.startDate })).sort((a, b) => b.last.localeCompare(a.last));
    return (
        <>
            <PageHeader title="Meetings" description="Only the people in a meeting can open it.">
                {canStartMeeting(viewer, company) && <MeetingChat viewer={viewer} company={company} today={today} />}
            </PageHeader>
            {coming.length ? (
                <ul className="grid gap-4 md:grid-cols-2 min-[1700px]:grid-cols-3">
                    {coming.map(({ meeting, people, next }) => (
                        <li key={meeting.id}>
                            <Link href={`/meetings/${meeting.id}`} className="flex h-full flex-col gap-6 pane p-6 outline-focus-ring transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 motion-reduce:hover:translate-y-0">
                                <span className="flex items-start justify-between gap-4">
                                    <span className="min-w-0"><span className="block text-xl font-semibold tracking-tight break-words text-primary">{meeting.title}</span><span className="mt-1 block text-sm text-tertiary">{repeatText(meeting)}, {meeting.minutes} minutes</span></span>
                                    {next === today && <Badge type="pill-color" size="sm" color="success">Today</Badge>}
                                </span>
                                <span className="mt-auto flex flex-wrap items-end justify-between gap-4">
                                    <span className="text-md font-medium text-primary">{formatDate(next!, { weekday: "short", day: "numeric", month: "short" })} at {meeting.time}</span>
                                    <span className="flex items-center gap-2"><span aria-hidden="true" className="flex -space-x-2">{people.slice(0, 4).map((person) => <Face key={person.id} person={person} />)}</span><span className="text-sm text-tertiary">{people.length} {people.length === 1 ? "person" : "people"}</span></span>
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : <p className="pane px-6 py-12 text-center text-md text-tertiary">{canStartMeeting(viewer, company) ? "No meetings coming up. Set one up, and its agenda fills itself from everyone's tasks." : "No meetings coming up."}</p>}
            {over.length > 0 && (
                <Section title="Finished" description="Their notes stay here.">
                    <ul className="divide-y divide-secondary">
                        {over.map(({ meeting, last }) => (
                            <li key={meeting.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                                <Link href={`/meetings/${meeting.id}`} className="min-w-0 rounded text-md font-medium break-words text-primary underline-offset-3 outline-focus-ring hover:underline focus-visible:outline-2">{meeting.title}</Link>
                                <span className="text-sm text-tertiary">{formatDate(last)}</span>
                            </li>
                        ))}
                    </ul>
                </Section>
            )}
        </>
    );
}
