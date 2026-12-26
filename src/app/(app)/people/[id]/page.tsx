import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { bringBack, invitePerson, markAsLeft, updateDetails, updatePerson } from "@/actions/people";
import { ActionButton, FormModal } from "@/components/app/action-form";
import { employmentLabel, Facts, PageHeader, roleLabel, Section } from "@/components/app/page";
import { DetailFields, JobFields } from "@/components/app/person-fields";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { db } from "@/db";
import { departments, employees, user } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { formatDate, todayIn } from "@/lib/dates";
import { canEditPerson, canSeePrivate, canSeeWork, isAdmin, isHr } from "@/lib/permissions";
import { activePeople, allDepartments, balances } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Person" };

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
    const viewer = await requireViewer();
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { timezone } = await getCompany();
    const today = todayIn(timezone);
    const [row] = await db.select({ person: employees, department: departments.name, joined: user.emailVerified }).from(employees)
        .leftJoin(departments, eq(departments.id, employees.departmentId)).leftJoin(user, eq(user.id, employees.userId)).where(eq(employees.id, id));
    if (!row || (row.person.status === "left" && !isHr(viewer))) notFound();
    const { person, department, joined } = row;
    const edit = canEditPerson(viewer, person);
    const seesWork = canSeeWork(viewer, person.id);
    const [people, groups, allowance] = await Promise.all([activePeople(), allDepartments(), seesWork ? balances(person.id, today.slice(0, 4)) : []]);
    const manager = people.find((p) => p.id === person.managerId);
    const reports = people.filter((p) => p.managerId === person.id);
    const link = (p: { id: string; firstName: string; lastName: string }) => <Button key={p.id} href={`/people/${p.id}`} size="sm" color="link-color">{fullName(p)}</Button>;

    return (
        <>
            <PageHeader title={fullName(person)} description={person.jobTitle}>
                {seesWork && <Button href={`/attendance?person=${person.id}`} size="sm" color="secondary">See attendance</Button>}
                {edit && person.status === "active" && !joined && <ActionButton action={invitePerson} fields={{ id: person.id }} color="secondary">{person.userId ? "Send invite again" : "Send invite"}</ActionButton>}
                {edit && person.status === "active" && person.id !== viewer.id && (
                    <FormModal trigger="Mark as left" color="secondary-destructive" danger title={`Mark ${fullName(person)} as left`} action={markAsLeft} submit="Mark as left"
                        description="They're signed out everywhere and can't sign in. Their records stay, and people who report to them move to their manager.">
                        <input type="hidden" name="id" value={person.id} />
                        <Input label="Last day" name="endDate" type="date" isRequired defaultValue={today} />
                    </FormModal>
                )}
                {edit && person.status === "left" && <ActionButton action={bringBack} fields={{ id: person.id }}>Bring back</ActionButton>}
            </PageHeader>
            {person.status === "left" && <p className="rounded-lg bg-warning-primary px-4 py-3 text-sm font-medium text-warning-primary">Left on {formatDate(person.endDate!)}.</p>}
            <div className="grid items-start gap-6 lg:grid-cols-2">
                <Section title="Job" action={edit && (
                    <FormModal trigger="Edit" color="secondary" title="Edit job" action={updatePerson} submit="Save changes">
                        <input type="hidden" name="id" value={person.id} />
                        <JobFields person={person} people={people} departments={groups} canSetRole={isAdmin(viewer)} today={today} />
                    </FormModal>
                )}>
                    <Facts items={[
                        ["Work email", person.email], ["Phone", person.phone],
                        ["Department", department ?? "None"], ["Manager", manager ? link(manager) : "None"],
                        ...(canSeePrivate(viewer, person) ? [["Employment type", employmentLabel[person.employmentType]], ["Start date", formatDate(person.startDate)], ["Access", roleLabel[person.role]]] as [string, string][] : []),
                        ...(reports.length ? [["Manages", <span key="r" className="flex flex-col items-start gap-1">{reports.map(link)}</span>] as [string, React.ReactNode]] : []),
                    ]} />
                </Section>
                {canSeePrivate(viewer, person) && (
                    <Section title="Personal details" description={person.id === viewer.id ? "Only you and HR can see these." : "Only this person and HR can see these."} action={(edit || person.id === viewer.id) && (
                        <FormModal trigger="Edit" color="secondary" title="Edit personal details" action={updateDetails} submit="Save changes"><DetailFields person={person} /></FormModal>
                    )}>
                        <Facts items={[["Personal email", person.personalEmail], ["Home address", person.address], ["Emergency contact", person.emergencyName], ["Emergency phone", person.emergencyPhone]]} />
                    </Section>
                )}
                {seesWork && (
                    <Section title={`Leave in ${today.slice(0, 4)}`}>
                        <Facts items={allowance.map((type) => [type.name, type.daysPerYear === null ? `${type.used} days used` : `${Math.max(0, type.daysPerYear - type.used)} of ${type.daysPerYear} days left`])} />
                    </Section>
                )}
            </div>
        </>
    );
}
