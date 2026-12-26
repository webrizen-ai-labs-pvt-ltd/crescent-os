import type { Metadata } from "next";
import { removeStep, saveStep } from "@/actions/onboarding";
import { FormModal } from "@/components/app/action-form";
import { ChatModal } from "@/components/app/chat-form";
import { Face } from "@/components/app/face";
import { Link } from "@/components/app/link";
import { DayRing } from "@/components/app/logo";
import { TaskList } from "@/components/app/onboarding";
import { PageHeader, Section } from "@/components/app/page";
import { Badge } from "@/components/base/badges/badges";
import { fullName } from "@/lib/audit";
import { formatDate, todayIn } from "@/lib/dates";
import { checklist, peopleOnboarding, tasksFor } from "@/lib/onboarding";
import { isHr, isManager } from "@/lib/permissions";
import { ownerLabel, stepAnswers, stepQuestions } from "@/lib/questions";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Onboarding" };

const short = { day: "numeric", month: "short" } as const;
const phases = [
    { title: "Before the first day", has: (days: number) => days < 0 },
    { title: "First week", has: (days: number) => days >= 0 && days <= 7 },
    { title: "After that", has: (days: number) => days > 7 },
];

const when = (days: number) => {
    const count = `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"}`;
    return days === 0 ? "On the start date" : days < 0 ? `${count} before they start` : `${count} after they start`;
};

export default async function OnboardingPage() {
    const viewer = await requireViewer(isManager);
    const [{ timezone }, people, mine, steps] = await Promise.all([getCompany(), peopleOnboarding(viewer), tasksFor(viewer), isHr(viewer) ? checklist() : []]);
    const today = todayIn(timezone);
    return (
        <>
            <PageHeader title="Onboarding" />
            {mine.length > 0 && <Section title="Waiting for you"><TaskList viewer={viewer} tasks={mine} today={today} showPerson /></Section>}
            <section className="flex flex-col gap-4">
                <h2 className="text-lg font-semibold tracking-tight text-primary">Getting started</h2>
                {people.length ? (
                    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
                        {people.map(({ person, done, total, next }) => (
                            <li key={person.id}>
                                <Link href={`/people/${person.id}`} className="flex h-full flex-col gap-5 pane p-6 outline-focus-ring transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 motion-reduce:hover:translate-y-0">
                                    <span className="flex items-start justify-between gap-4">
                                        <span className="min-w-0"><Face person={person} size="md" /><span className="mt-3 block truncate text-md font-semibold text-primary">{fullName(person)}</span><span className="block truncate text-sm text-tertiary">{person.jobTitle}, starts {formatDate(person.startDate, short)}</span></span>
                                        <span className="relative flex size-24 shrink-0 items-center justify-center"><DayRing done={done / total} className="absolute inset-0 size-full" /><span className="text-sm font-semibold text-primary">{done}/{total}<span className="sr-only"> steps done</span></span></span>
                                    </span>
                                    {next && <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm text-secondary">{next.title}<Badge type="pill-color" size="sm" color={next.dueDate < today ? "error" : "gray"}>{next.dueDate < today ? "Was due" : "Due"} {formatDate(next.dueDate, short)}</Badge></span>}
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : <p className="pane px-6 py-12 text-center text-md text-tertiary">{isHr(viewer) ? "Nobody is being onboarded. It starts when you add a person, or from their page." : "Nobody on your team is being onboarded."}</p>}
            </section>
            {isHr(viewer) && (
                <Section title="Checklist for new people" description="Changes apply to people you start onboarding from now on."
                    action={<ChatModal trigger="Add step" color="secondary" title="Add a step" action={saveStep} submit="Add step" intro="This will be added for everyone who joins from now on." questions={stepQuestions()} />}>
                    {steps.length ? (
                        <div className="grid gap-8 lg:grid-cols-3">
                            {phases.map(({ title, has }) => {
                                const group = steps.filter((step) => has(step.dueDays));
                                return (
                                    <section key={title}>
                                        <h3 className="text-sm font-semibold text-primary">{title}</h3>
                                        <ol className="relative mt-3 flex flex-col gap-3 border-l border-primary pl-5">
                                            {group.map((step) => (
                                                <li key={step.id} className="relative rounded-2xl well p-4 text-sm before:absolute before:top-5.5 before:-left-[1.53rem] before:size-2 before:rounded-full before:bg-brand-solid">
                                                    <p className="font-medium text-primary">{step.title}</p>
                                                    <p className="text-tertiary">{ownerLabel[step.owner]}, {when(step.dueDays).toLowerCase()}{step.needsFile && ", asks for a file"}</p>
                                                    <div className="mt-1.5 -ml-3 flex">
                                                        <ChatModal trigger="Edit" color="tertiary" title="Edit step" action={saveStep} submit="Save changes" fixed={{ id: step.id }} known={stepAnswers(step)} intro="Tap anything to change it." questions={stepQuestions()} />
                                                        <FormModal trigger="Remove" color="tertiary-destructive" danger title="Remove this step?" description={`New people won't get "${step.title}". Anyone already being onboarded keeps it.`} action={removeStep} submit="Remove step"><input type="hidden" name="id" value={step.id} /></FormModal>
                                                    </div>
                                                </li>
                                            ))}
                                            {!group.length && <li className="py-1 text-sm text-tertiary">No steps</li>}
                                        </ol>
                                    </section>
                                );
                            })}
                        </div>
                    ) : <p className="text-sm text-tertiary">Add the first thing a new person, their manager or HR should do.</p>}
                </Section>
            )}
        </>
    );
}
