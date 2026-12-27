import { and, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import { ClockCard } from "@/components/app/clock-card";
import { lightAt } from "@/brand/light";
import { DataTable } from "@/components/app/data-table";
import { LiveLight } from "@/components/app/live-light";
import { TaskList } from "@/components/app/onboarding";
import { PageHeader, Person, Section } from "@/components/app/page";
import { AddPasskeyButton } from "@/components/app/passkeys";
import { Week } from "@/components/app/week";
import { BadgeWithDot } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { db } from "@/db";
import { employees, leaveRequests, passkey, timeEntries } from "@/db/schema";
import { addDays, formatDate, formatDuration, formatTime, todayIn, weekStart } from "@/lib/dates";
import { tasksFor } from "@/lib/onboarding";
import { canSeeWork, isHr, isManager } from "@/lib/permissions";
import { activePeople, entriesBetween, workedSeconds, startedBetween } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

/** Rows shown before asking for the rest. Hundreds of rows make the page slow to open. */
const MANY = 50;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ team?: string | string[] }> }) {
    const viewer = await requireViewer();
    const { timezone, hoursPerDay } = await getCompany();
    const today = todayIn(timezone);
    const monday = weekStart(today);
    const [week, away, keys, people, tasks] = await Promise.all([
        entriesBetween(viewer.id, monday, addDays(monday, 6), timezone),
        db.select({ person: employees, until: leaveRequests.endDate }).from(leaveRequests).innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
            .where(and(eq(leaveRequests.status, "approved"), eq(employees.status, "active"), lte(leaveRequests.startDate, today), gte(leaveRequests.endDate, today))),
        db.select({ id: passkey.id }).from(passkey).where(eq(passkey.userId, viewer.userId!)).limit(1),
        activePeople(),
        tasksFor(viewer),
    ]);
    const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index)).map((day) => ({ day, seconds: week.filter((entry) => entry.day === day).reduce((sum, entry) => sum + entry.worked, 0) }));

    const everyone = (await searchParams).team === "all";
    const team = isManager(viewer) ? people.filter((person) => person.id !== viewer.id && canSeeWork(viewer, person.id)) : [];
    const worked = team.length ? await db.select({
        employeeId: timeEntries.employeeId, seconds: sql<number>`sum(${workedSeconds})::int`, open: sql<"work" | "break" | null>`max(case when ${timeEntries.endedAt} is null then ${timeEntries.kind}::text end)`,
    }).from(timeEntries).where(or(startedBetween(today, today, timezone), isNull(timeEntries.endedAt))).groupBy(timeEntries.employeeId) : [];
    const byPerson = new Map(worked.map((row) => [row.employeeId, row]));
    const hidden = isManager(viewer) && tasks.length > MANY;
    const awayIds = new Set(away.map((row) => row.person.id));

    return (
        <>
            <PageHeader title={`Hello, ${viewer.firstName}`} description={formatDate(today, { weekday: "long", day: "numeric", month: "long" })} moon={false} />
            <ClockCard art={lightAt(Number(formatTime(new Date(), timezone).slice(0, 2)))} />
            <div className="grid gap-7 lg:grid-cols-[1.5fr_1fr]">
                <Section title="Your week" action={<Button href="/attendance" size="sm" color="secondary">See attendance</Button>}><Week days={days} today={today} hoursPerDay={hoursPerDay} /></Section>
                <Section title="Away today">
                    {away.length ? (
                        <ul className="flex flex-col gap-4">
                            {away.map(({ person, until }) => <li key={person.id}><Person person={person} detail={`Until ${formatDate(until, { day: "numeric", month: "short" })}`} /></li>)}
                        </ul>
                    ) : (
                        <div className="relative isolate flex h-46 items-end overflow-hidden rounded-3xl p-3">
                            <LiveLight art="sand" className="absolute inset-0 -z-1" />
                            <p className="rounded-full bg-white/75 px-4 py-2 text-sm font-medium text-neutral-950 shadow-[inset_0_0_0_1px_rgb(255_255_255/.9)] backdrop-blur-lg">Nobody is on leave</p>
                        </div>
                    )}
                </Section>
            </div>
            {tasks.length > 0 && <Section title="To do" description={hidden ? `The first ${MANY} of ${tasks.length}, most urgent first. The rest are on the Onboarding page.` : undefined}><TaskList viewer={viewer} tasks={hidden ? tasks.slice(0, MANY) : tasks} today={today} showPerson /></Section>}
            {!keys.length && (
                <Section title="Sign in faster" description="Use your fingerprint, face or screen lock instead of an email link."><AddPasskeyButton /></Section>
            )}
            {isHr(viewer) && people.length === 1 ? (
                <Section title="Add your team" description="Add people one by one. Each person gets an email invite.">
                    <div className="flex flex-wrap gap-3">
                        <Button href="/people/new" size="sm">Add a person</Button>
                        <Button href="/settings" size="sm" color="secondary">Review leave and holidays</Button>
                    </div>
                </Section>
            ) : team.length > 0 && (
                <DataTable title={isHr(viewer) ? "Everyone today" : "Your team today"} columns={["Name", "Status", "Worked"]} empty="Nobody yet."
                    action={team.length > MANY && <Button href={everyone ? "/" : "/?team=all"} size="sm" color="secondary">{everyone ? "Show fewer" : `Show all ${team.length}`}</Button>}
                    rows={(everyone ? team : team.slice(0, MANY)).map((person) => {
                        const row = byPerson.get(person.id);
                        const [color, label] = row?.open === "break" ? ["warning", "On a break"] as const : row?.open ? ["success", "Working"] as const : awayIds.has(person.id) ? ["blue", "On leave"] as const : row ? ["gray", "Clocked out"] as const : ["gray", "Not in"] as const;
                        return {
                            id: person.id, href: `/attendance?person=${person.id}`,
                            cells: [<Person key="p" person={person} detail={person.jobTitle} />, <BadgeWithDot key="s" type="pill-color" size="sm" color={color}>{label}</BadgeWithDot>, row ? formatDuration(row.seconds) : "0h 00m"],
                        };
                    })} />
            )}
        </>
    );
}
