import { and, eq, gte, lte, sql } from "drizzle-orm";
import { ClockCard } from "@/components/app/clock-card";
import { DataTable } from "@/components/app/data-table";
import { PageHeader, Person, Section } from "@/components/app/page";
import { AddPasskeyButton } from "@/components/app/passkeys";
import { BadgeWithDot } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { db } from "@/db";
import { employees, leaveRequests, passkey, timeEntries } from "@/db/schema";
import { formatDate, formatDuration, formatTime, todayIn } from "@/lib/dates";
import { canSeeWork, isHr, isManager } from "@/lib/permissions";
import { activePeople, entriesBetween, entrySeconds, openEntry } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export default async function HomePage() {
    const viewer = await requireViewer();
    const { timezone, hoursPerDay } = await getCompany();
    const today = todayIn(timezone);
    const [entries, open, away, keys, people] = await Promise.all([
        entriesBetween(viewer.id, today, today, timezone),
        openEntry(viewer.id),
        db.select({ person: employees, until: leaveRequests.endDate }).from(leaveRequests).innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
            .where(and(eq(leaveRequests.status, "approved"), eq(employees.status, "active"), lte(leaveRequests.startDate, today), gte(leaveRequests.endDate, today))),
        db.select({ id: passkey.id }).from(passkey).where(eq(passkey.userId, viewer.userId!)).limit(1),
        activePeople(),
    ]);
    // An entry left open overnight still counts in the timer, or the card would show 0 while running.
    const seconds = entries.reduce((sum, entry) => sum + entry.seconds, 0) + (open && !entries.some((entry) => !entry.endedAt) ? open.seconds : 0);

    const team = isManager(viewer) ? people.filter((person) => person.id !== viewer.id && canSeeWork(viewer, person.id)) : [];
    const worked = team.length ? await db.select({
        employeeId: timeEntries.employeeId, seconds: sql<number>`sum(${entrySeconds})::int`, open: sql<boolean>`bool_or(${timeEntries.endedAt} is null)`,
    }).from(timeEntries).where(sql`(${timeEntries.startedAt} at time zone ${timezone})::date = ${today}::date or ${timeEntries.endedAt} is null`).groupBy(timeEntries.employeeId) : [];
    const byPerson = new Map(worked.map((row) => [row.employeeId, row]));
    const awayIds = new Set(away.map((row) => row.person.id));

    return (
        <>
            <PageHeader title={`Hello, ${viewer.firstName}`} description={formatDate(today, { weekday: "long", day: "numeric", month: "long" })} />
            <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
                <ClockCard seconds={seconds} since={open ? formatTime(open.startedAt, timezone) : null} hoursPerDay={hoursPerDay} />
                <Section title="Away today">
                    {away.length ? (
                        <ul className="flex flex-col gap-4">
                            {away.map(({ person, until }) => <li key={person.id}><Person person={person} detail={`Until ${formatDate(until, { day: "numeric", month: "short" })}`} /></li>)}
                        </ul>
                    ) : <p className="text-sm text-tertiary">Nobody is on leave.</p>}
                </Section>
            </div>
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
                    rows={team.map((person) => {
                        const row = byPerson.get(person.id);
                        const [color, label] = row?.open ? ["success", "Working"] as const : awayIds.has(person.id) ? ["blue", "On leave"] as const : row ? ["gray", "Clocked out"] as const : ["gray", "Not in"] as const;
                        return {
                            id: person.id, href: `/attendance?person=${person.id}`,
                            cells: [<Person key="p" person={person} detail={person.jobTitle} />, <BadgeWithDot key="s" type="pill-color" size="sm" color={color}>{label}</BadgeWithDot>, row ? formatDuration(row.seconds) : "0h 00m"],
                        };
                    })} />
            )}
        </>
    );
}
