import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { bringBack, invitePerson, markAsLeft, updateDetails, updatePerson } from "@/actions/people";
import { addTask, startOnboarding } from "@/actions/onboarding";
import { saveResponsibilities } from "@/actions/work";
import { ActionButton, FormModal } from "@/components/app/action-form";
import { ChatModal } from "@/components/app/chat-form";
import { AddDocument, DocumentList } from "@/components/app/documents";
import { Face } from "@/components/app/face";
import { DayRing } from "@/components/app/logo";
import { TaskList } from "@/components/app/onboarding";
import { Duties, Facts, PageHeader, Section } from "@/components/app/page";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { TextArea } from "@/components/base/textarea/textarea";
import { db } from "@/db";
import { departments, employees, user } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { formatDate, todayIn } from "@/lib/dates";
import { documentsOf } from "@/lib/documents";
import { isId } from "@/lib/form";
import { tasksOf } from "@/lib/onboarding";
import { canAddDocument, canEditPerson, canPlanFor, canSeePrivate, canSeeTasks, canSeeWork, isAdmin, isHr } from "@/lib/permissions";
import { detailAnswers, detailQuestions, employmentLabel, jobAnswers, jobQuestions, roleLabel, stepQuestions } from "@/lib/questions";
import { activePeople, allDepartments, balances } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Person" };

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
    const viewer = await requireViewer();
    const { id } = await params;
    if (!isId(id)) notFound();
    const company = await getCompany();
    const { timezone } = company;
    const today = todayIn(timezone);
    const [row] = await db.select({ person: employees, department: departments.name, joined: user.emailVerified }).from(employees)
        .leftJoin(departments, eq(departments.id, employees.departmentId)).leftJoin(user, eq(user.id, employees.userId)).where(eq(employees.id, id));
    if (!row || (row.person.status === "left" && !isHr(viewer))) notFound();
    const { person, department, joined } = row;
    const edit = canEditPerson(viewer, person);
    const seesWork = canSeeWork(viewer, person.id);
    const duties = edit || canPlanFor(viewer, person.id, company);
    const seesPrivate = canSeePrivate(viewer, person);
    const [people, groups, allowance, files, tasks] = await Promise.all([activePeople(), allDepartments(), seesWork ? balances(person.id, today.slice(0, 4)) : [], seesPrivate ? documentsOf(viewer, person.id) : [], seesWork ? tasksOf(person.id) : []]);
    const manager = people.find((p) => p.id === person.managerId);
    const reports = people.filter((p) => p.managerId === person.id);
    const link = (p: { id: string; firstName: string; lastName: string }) => <Button key={p.id} href={`/people/${p.id}`} size="sm" color="link-color">{fullName(p)}</Button>;

    return (
        <>
            <PageHeader title={fullName(person)} description={person.jobTitle} before={<Face person={person} size="xl" />}>
                {person.status === "active" && canSeeTasks(viewer, person.id, company) && <Button href={person.id === viewer.id ? "/work" : `/work?view=team&person=${person.id}`} size="sm" color="secondary">See work</Button>}
                {seesWork && <Button href={`/attendance?person=${person.id}`} size="sm" color="secondary">See attendance</Button>}
                {edit && person.status === "active" && !tasks.length && <ActionButton action={startOnboarding} fields={{ id: person.id }} color="secondary">Start onboarding</ActionButton>}
                {edit && person.status === "active" && !joined && <ActionButton action={invitePerson} fields={{ id: person.id }} color="secondary">{person.userId ? "Send invite again" : "Send invite"}</ActionButton>}
                {edit && person.status === "active" && person.id !== viewer.id && (
                    <FormModal trigger="Mark as left" color="secondary-destructive" danger title={`Mark ${fullName(person)} as left`} action={markAsLeft} submit="Mark as left"
                        description="They're signed out everywhere and can't sign in. Their records stay, and people who report to them move to their manager, along with any unfinished work and meetings.">
                        <input type="hidden" name="id" value={person.id} />
                        <Input label="Last day" name="endDate" type="date" isRequired defaultValue={today} />
                    </FormModal>
                )}
                {edit && person.status === "left" && <ActionButton action={bringBack} fields={{ id: person.id }}>Bring back</ActionButton>}
            </PageHeader>
            {person.status === "left" && <p className="rounded-2xl bg-warning-primary px-5 py-3 text-sm font-medium text-warning-primary">Left on {formatDate(person.endDate!)}.</p>}
            {seesWork && person.status === "active" && tasks.length > 0 && (
                <Section title="Onboarding" description={`${tasks.filter((task) => task.doneAt).length} of ${tasks.length} steps done`} action={edit && (
                    <ChatModal trigger="Add step" color="secondary" title={`Add a step for ${person.firstName}`} action={addTask} submit="Add step" fixed={{ employeeId: person.id }}
                        intro={`This step is only for ${person.firstName}.`} questions={stepQuestions(today)} />
                )}>
                    <TaskList viewer={viewer} tasks={tasks.map((task) => ({ task, person }))} today={today} />
                </Section>
            )}
            <div className="grid items-start gap-7 lg:grid-cols-2">
                <Section title="Job" action={edit && (
                    <ChatModal trigger="Edit" color="secondary" title="Edit job" action={updatePerson} submit="Save changes" fixed={{ id: person.id }} known={jobAnswers(person)}
                        intro="Here's what I have. Tap anything to change it." questions={jobQuestions({ person, people, departments: groups, canSetRole: isAdmin(viewer), today })} />
                )}>
                    <Facts items={[
                        ["Work email", person.email], ["Phone", person.phone],
                        ["Department", department ?? "None"], ["Manager", manager ? link(manager) : "None"],
                        ...(seesPrivate ? [["Employment type", employmentLabel[person.employmentType]], ["Start date", formatDate(person.startDate)], ["Access", roleLabel[person.role] + (person.canAssign ? ", gives work to anyone" : "")]] as [string, string][] : []),
                        ...(reports.length ? [["Manages", <span key="r" className="flex flex-col items-start gap-1">{reports.map(link)}</span>] as [string, React.ReactNode]] : []),
                    ]} />
                </Section>
                {(person.responsibilities || duties) && (
                    <Section title="Responsible for" action={duties && (
                        <FormModal trigger="Edit" color="secondary" title={`What ${person.firstName} is responsible for`} description="Things they look after all the time. Everyone can see these." action={saveResponsibilities} submit="Save">
                            <input type="hidden" name="id" value={person.id} />
                            <TextArea label="One per line" name="responsibilities" rows={6} maxLength={1000} defaultValue={person.responsibilities ?? ""} placeholder={"Payroll\nSupplier contracts"} />
                        </FormModal>
                    )}>
                        {person.responsibilities ? <Duties text={person.responsibilities} /> : <p className="text-sm text-tertiary">Nothing written down yet.</p>}
                    </Section>
                )}
                {seesPrivate && (
                    <Section title="Personal details" description={person.id === viewer.id ? "Only you and HR can see these." : "Only this person and HR can see these."} action={(edit || person.id === viewer.id) && (
                        <ChatModal trigger="Edit" color="secondary" title="Edit personal details" action={updateDetails} submit="Save changes" fixed={{ id: person.id }} known={detailAnswers(person)}
                            intro="Here's what I have. Tap anything to change it." questions={detailQuestions} />
                    )}>
                        <Facts items={[["Personal email", person.personalEmail], ["Home address", person.address], ["Emergency contact", person.emergencyName], ["Emergency phone", person.emergencyPhone]]} />
                    </Section>
                )}
                {seesPrivate && (
                    <Section title="Documents" description={person.id === viewer.id ? "Only you and HR can see these." : "Managers can't see these."} action={canAddDocument(viewer, person) && <AddDocument viewer={viewer} person={person} />}>
                        <DocumentList viewer={viewer} documents={files} person={person} timezone={timezone} empty="No documents yet." />
                    </Section>
                )}
                {seesWork && (
                    <Section title={`Leave in ${today.slice(0, 4)}`}>
                        <dl className="flex flex-col gap-4">
                            {allowance.map((type) => {
                                const left = type.daysPerYear === null ? null : Math.max(0, type.daysPerYear - type.used);
                                return (
                                    <div key={type.id} className="flex items-center gap-4">
                                        <DayRing small done={left === null || !type.daysPerYear ? 0 : left / type.daysPerYear} className="size-11" />
                                        <div><dt className="text-sm text-tertiary">{type.name}</dt><dd className="text-sm font-medium text-primary">{left === null ? `${type.used} days used, no limit` : `${left} of ${type.daysPerYear} days left`}</dd></div>
                                    </div>
                                );
                            })}
                        </dl>
                    </Section>
                )}
            </div>
        </>
    );
}
