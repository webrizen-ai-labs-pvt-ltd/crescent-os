import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { carryOver, saveTask } from "@/actions/work";
import { ActionButton } from "@/components/app/action-form";
import { ChatModal } from "@/components/app/chat-form";
import { Face } from "@/components/app/face";
import { Link } from "@/components/app/link";
import { DayRing } from "@/components/app/logo";
import { Duties, PageHeader, Section } from "@/components/app/page";
import { WorkList } from "@/components/app/work";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import type { Company, Employee, Task } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { addDays, formatDate, formatRange, isDate, lastWorkday, todayIn, weekStart } from "@/lib/dates";
import { canAssignTo, canChangeTask, canSeeTasks, hasTeamWork, type Viewer } from "@/lib/permissions";
import { activePeople } from "@/lib/queries";
import { taskQuestions } from "@/lib/questions";
import { getCompany, requireViewer } from "@/lib/session";
import { awayIn, PROJECT_TASKS, projectNames, projectProgress, projectTasks, weekOf, withGiver } from "@/lib/work";

export const metadata: Metadata = { title: "Work" };

const PAGE = 30;
const short = { day: "numeric", month: "short" } as const;
const tasksText = (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`;
const empty = "pane px-6 py-12 text-center text-md text-tertiary";

type Base = { viewer: Viewer; company: Company; people: Employee[]; today: string; monday: string; projects: string[] };

export default async function WorkPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const viewer = await requireViewer();
    const company = await getCompany();
    const params = await searchParams;
    const team = hasTeamWork(viewer, company);
    const view = params.view === "projects" ? "projects" : params.view === "team" && team ? "team" : "me";
    const today = todayIn(company.timezone);
    const monday = weekStart(isDate(params.week) ? params.week : today);
    const people = (await activePeople()).filter((person) => canSeeTasks(viewer, person.id, company));
    const projects = await projectNames(people.map(({ id }) => id));
    const base = { viewer, company, people, today, monday, projects };

    return (
        <>
            {view === "projects" ? <Projects {...base} name={typeof params.project === "string" ? params.project : undefined} />
                : view === "me" ? <OnePerson {...base} person={viewer} />
                    : params.person !== undefined ? <OnePerson {...base} person={people.find(({ id }) => id === params.person) ?? notFound()} />
                        : <Team {...base} q={typeof params.q === "string" ? params.q.trim() : ""} show={Math.max(PAGE, Math.trunc(Number(params.show)) || 0)} />}
            <nav aria-label="Work" className="order-first flex flex-wrap gap-2 lg:hidden">
                {([["me", "Yours"], ...(team ? [["team", "Team"]] : []), ["projects", "Projects"]] as const).map(([value, label]) => <Button key={value} href={`/work?view=${value}`} size="sm" color={value === view ? "primary" : "secondary"}>{label}</Button>)}
            </nav>
        </>
    );
}

const WeekButtons = ({ base, monday, today }: { base: string; monday: string; today: string }) => (
    <>
        <Button href={`${base}&week=${addDays(monday, -7)}`} size="sm" color="secondary">Previous week</Button>
        {monday !== weekStart(today) && <Button href={base} size="sm" color="secondary">This week</Button>}
        <Button href={`${base}&week=${addDays(monday, 7)}`} size="sm" color="secondary">Next week</Button>
    </>
);

/** Work planned for a week is due on its last working day unless someone says otherwise. */
const usualDue = ({ monday, today, company }: Base) => {
    const due = lastWorkday(monday, company.workDays);
    return due < today ? today : due;
};

async function OnePerson({ person, ...base }: Base & { person: Employee }) {
    const { viewer, company, today, monday, projects } = base;
    const own = person.id === viewer.id;
    const current = monday === weekStart(today);
    const sunday = addDays(monday, 6);
    const [list, away] = await Promise.all([weekOf([person.id], monday, current).then(withGiver), awayIn([person.id], monday)]);
    const late = list.filter(({ dueDate }) => dueDate < monday);
    const week = list.filter(({ dueDate }) => dueDate >= monday && dueDate <= sunday);
    const later = list.filter(({ dueDate }) => dueDate > sunday);
    const done = week.filter(({ status }) => status === "done").length;
    const leave = away.get(person.id);
    const shared = { viewer, rules: company, today, projects };
    return (
        <>
            <PageHeader title={own ? "Your work" : `${fullName(person)}'s work`} description={formatRange(monday, sunday)}>
                {canAssignTo(viewer, person.id, company) && (
                    <ChatModal trigger="Add task" title={own ? "Add a task" : `Add a task for ${person.firstName}`} action={saveTask} submit={own ? "Add task" : "Give task"} fixed={{ employeeId: person.id }}
                        intro={own ? "Let's add something to your list." : person.userId ? `${person.firstName} will see this on their home page.` : `It will be waiting when ${person.firstName} first signs in.`} questions={taskQuestions({ own, projects, due: usualDue(base) })} />
                )}
                <WeekButtons base={own ? "/work?view=me" : `/work?view=team&person=${person.id}`} monday={monday} today={today} />
            </PageHeader>
            {leave && <p className="rounded-2xl bg-warning-primary px-5 py-3 text-sm font-medium text-warning-primary">{own ? "You're" : `${person.firstName} is`} on leave {formatRange(leave.from, leave.to)}.</p>}
            {late.length > 0 && (
                <Section title="Late" description={own ? "Finish these first, or agree on a new date." : "Agree on a new date, or drop what no longer matters."}
                    action={late.some((task) => canChangeTask(viewer, task, company)) && <ActionButton action={carryOver} fields={{ employeeId: person.id }} color="secondary">Move to this week</ActionButton>}>
                    <WorkList {...shared} tasks={late} />
                </Section>
            )}
            <Section title={current ? "This week" : `Week of ${formatDate(monday, short)}`} description={week.length ? `${done} of ${tasksText(week.length)} done` : undefined}>
                {week.length ? <WorkList {...shared} tasks={week} /> : <p className="py-4 text-md text-tertiary">{own ? "Nothing planned. Add your first task, or enjoy the calm." : "Nothing planned yet."}</p>}
            </Section>
            {later.length > 0 && <Section title="Coming up"><WorkList {...shared} tasks={later} /></Section>}
            {person.responsibilities && (
                <Section title={own ? "You're responsible for" : `${person.firstName} is responsible for`}>
                    <Duties text={person.responsibilities} />
                </Section>
            )}
        </>
    );
}

async function Team({ q, show, ...base }: Base & { q: string; show: number }) {
    const { viewer, company, people, today, monday, projects } = base;
    const current = monday === weekStart(today);
    const sunday = addDays(monday, 6);
    const others = people.filter(({ id }) => id !== viewer.id);
    const found = q ? others.filter((person) => `${fullName(person)} ${person.jobTitle}`.toLowerCase().includes(q.toLowerCase())) : others;
    const shown = found.slice(0, show);
    const ids = shown.map(({ id }) => id);
    const [list, away] = await Promise.all([weekOf(ids, monday, current), awayIn(ids, monday)]);
    const byPerson = Map.groupBy(list, ({ employeeId }) => employeeId);
    const givable = others.filter(({ id }) => canAssignTo(viewer, id, company)).map((person) => ({ id: person.id, name: fullName(person) }));
    const week = current ? "" : `&week=${monday}`;
    return (
        <>
            <PageHeader title="Team work" description={formatRange(monday, sunday)}>
                {givable.length > 0 && <ChatModal trigger="Give work" title="Give work" action={saveTask} submit="Give task" intro="One task, one person, one date." questions={taskQuestions({ people: givable, projects, due: usualDue(base) })} />}
                <WeekButtons base={`/work?view=team${q ? `&q=${encodeURIComponent(q)}` : ""}`} monday={monday} today={today} />
            </PageHeader>
            {others.length > 6 && (
                <form className="flex items-end gap-3">
                    <input type="hidden" name="view" value="team" />{!current && <input type="hidden" name="week" value={monday} />}
                    <Input label="Find someone" name="q" type="search" defaultValue={q} placeholder="Name or job title" className="max-w-80" />
                    <Button type="submit" size="md" color="secondary">Search</Button>
                </form>
            )}
            {shown.length ? (
                <ul className="grid gap-4 md:grid-cols-2 min-[1700px]:grid-cols-3">
                    {shown.map((person) => {
                        const all = byPerson.get(person.id) ?? [];
                        const plan = all.filter(({ dueDate }) => dueDate >= monday && dueDate <= sunday);
                        const done = plan.filter(({ status }) => status === "done").length;
                        const late = all.filter(({ dueDate, status }) => dueDate < today && status !== "done").length;
                        const stuck = all.filter(({ status }) => status === "stuck").length;
                        const leave = away.get(person.id);
                        return (
                            <li key={person.id}>
                                <Link href={`/work?view=team&person=${person.id}${week}`} className="flex h-full flex-col gap-5 pane p-6 outline-focus-ring transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 motion-reduce:hover:translate-y-0">
                                    <span className="flex items-start justify-between gap-4">
                                        <span className="min-w-0"><Face person={person} size="md" /><span className="mt-3 block truncate text-md font-semibold text-primary">{fullName(person)}</span><span className="block truncate text-sm text-tertiary">{person.jobTitle}</span></span>
                                        <span className="relative flex size-20 shrink-0 items-center justify-center"><DayRing small done={plan.length ? done / plan.length : 0} className="absolute inset-0 size-full" /><span className="text-sm font-semibold text-primary">{done}/{plan.length}<span className="sr-only"> tasks done</span></span></span>
                                    </span>
                                    {plan.length ? <Summary plan={plan} /> : <span className="text-sm text-tertiary">Nothing planned</span>}
                                    {(leave || late > 0 || stuck > 0) && (
                                        <span className="mt-auto flex flex-wrap gap-1.5">
                                            {stuck > 0 && <Badge type="pill-color" size="sm" color="warning">{stuck} stuck</Badge>}
                                            {late > 0 && <Badge type="pill-color" size="sm" color="error">{late} late</Badge>}
                                            {leave && <Badge type="pill-color" size="sm" color="blue">On leave {leave.from === leave.to ? formatDate(leave.from, short) : `${formatDate(leave.from, short)} to ${formatDate(leave.to, short)}`}</Badge>}
                                        </span>
                                    )}
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            ) : <p className={empty}>{q ? "Nobody matches. Try a shorter search." : "There's nobody else here yet."}</p>}
            {found.length > shown.length && <Button href={`/work?${new URLSearchParams({ view: "team", ...(q && { q }), ...(!current && { week: monday }), show: String(show + PAGE) })}`} size="md" color="secondary" className="self-center">Show more</Button>}
        </>
    );
}

const Summary = ({ plan }: { plan: Task[] }) => (
    <span className="flex flex-col gap-1.5 text-sm">
        {plan.slice(0, 3).map((task) => <span key={task.id} className={task.status === "done" ? "truncate text-tertiary line-through" : "truncate text-secondary"}>{task.title}</span>)}
        {plan.length > 3 && <span className="text-tertiary">and {plan.length - 3} more</span>}
    </span>
);

async function Projects({ viewer, company, people, today, projects, name }: Base & { name?: string }) {
    const ids = people.map(({ id }) => id);
    const names = new Map(people.map((person) => [person.id, fullName(person)]));
    if (name !== undefined) {
        const wanted = name.replaceAll("\0", "");
        const [[progress], list] = await Promise.all([projectProgress(ids, today, wanted), projectTasks(ids, wanted).then(withGiver)]);
        if (!progress) notFound();
        return (
            <>
                <PageHeader title={name} description="Everything in this project that you can see."><Button href="/work?view=projects" size="sm" color="secondary">All projects</Button></PageHeader>
                <Section title="Tasks" description={`${progress.done} of ${tasksText(progress.total)} done${progress.total > PROJECT_TASKS ? `. Showing ${PROJECT_TASKS}, open work first` : ""}`}>
                    <WorkList viewer={viewer} rules={company} tasks={list} today={today} projects={projects} who={(task) => names.get(task.employeeId)} />
                </Section>
            </>
        );
    }
    const list = await projectProgress(ids, today);
    return (
        <>
            <PageHeader title="Projects" description="How each one is going, from the tasks you can see." />
            {list.length ? (
                <ul className="grid gap-4 md:grid-cols-2 min-[1700px]:grid-cols-3">
                    {list.map((project) => (
                        <li key={project.name}>
                            <Link href={`/work?view=projects&project=${encodeURIComponent(project.name!)}`} className="flex h-full items-center justify-between gap-5 pane p-6 outline-focus-ring transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 motion-reduce:hover:translate-y-0">
                                <span className="min-w-0">
                                    <span className="block truncate text-xl font-semibold tracking-tight text-primary">{project.name}</span>
                                    <span className="mt-1 block text-sm text-tertiary">{project.done === project.total ? "All done" : project.next ? `Next due ${formatDate(project.next, short)}` : "Everything left is late"}, {project.people} {project.people === 1 ? "person" : "people"}</span>
                                    <span className="mt-3 flex flex-wrap gap-1.5 empty:hidden">
                                        {project.stuck > 0 && <Badge type="pill-color" size="sm" color="warning">{project.stuck} stuck</Badge>}
                                        {project.late > 0 && <Badge type="pill-color" size="sm" color="error">{project.late} late</Badge>}
                                    </span>
                                </span>
                                <span className="relative flex size-24 shrink-0 items-center justify-center"><DayRing done={project.done / project.total} className="absolute inset-0 size-full" /><span className="text-sm font-semibold text-primary">{project.done}/{project.total}<span className="sr-only"> tasks done</span></span></span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : <p className={empty}>No projects yet. Name one when you add a task, and it appears here.</p>}
        </>
    );
}
