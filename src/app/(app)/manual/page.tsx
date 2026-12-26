import type { Metadata } from "next";
import { Link } from "@/components/app/link";
import { PageHeader } from "@/components/app/page";
import { Button } from "@/components/base/buttons/button";
import type { Company } from "@/db/schema";
import { INVITE_DAYS } from "@/lib/invites";
import { isAdmin, isHr, isManager, type Viewer } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "User manual" };

type Topic = { id: string; title: string; about: string; steps: string[]; notes?: string[]; open?: { href: string; label: string } };

/** Only what this person can really do, in the order they are likely to need it. */
const chapters = (viewer: Viewer, { hoursPerDay, paidBreaks }: Company): { title: string; topics: Topic[] }[] => [
    ...(isHr(viewer) ? [{
        title: "Set up the company",
        topics: [
            {
                id: "setup", title: "Get ready for your team", about: "Do this once, before you add people.",
                steps: [
                    ...(isAdmin(viewer) ? ["Open Settings, then Company. Check the time zone, working days, hours in a day and whether breaks are paid. Attendance and leave are counted with these."] : []),
                    "In Settings, open Leave types and set how many days people get each year.",
                    "Add your public holidays. They're never taken from anyone's leave.",
                    "Add departments if you use them.",
                    ...(isAdmin(viewer) ? ["Open Email and send yourself a test. Invites and sign-in links need email to work."] : []),
                ],
                open: { href: "/settings", label: "Open settings" },
            },
            {
                id: "add-people", title: "Add someone to the team", about: "A short chat asks for what's needed. Tap any answer to change it before you finish.",
                steps: ["Open People and choose Add a person.", "Answer the questions. Their badge fills in as you go.", "Say yes to the invite, and they get an email with a link to join.", "Say yes to onboarding to give them the checklist."],
                notes: [`Invites work once and last ${INVITE_DAYS} days. To send another, open their page and choose Send invite again.`, "Who someone reports to decides who approves their leave."],
                open: { href: "/people/new", label: "Add a person" },
            },
            {
                id: "checklist", title: "Plan the onboarding checklist", about: "Everyone who joins gets the same steps, split between them, their manager and HR.",
                steps: ["Open Onboarding and scroll to the checklist.", "Add, edit or remove steps. Each has an owner and a due date counted from the start date.", "For a step that only one person needs, add it on that person's page instead."],
                notes: ["Changes apply to people you start onboarding from now on."],
                open: { href: "/onboarding", label: "Open onboarding" },
            },
            {
                id: "leaving", title: "When someone leaves", about: "They lose access at once, and their records stay.",
                steps: ["Open their page and choose Mark as left.", "Enter their last day and confirm."],
                notes: ["People who reported to them move to their manager.", "If they return, open their page and choose Bring back. They can sign in again right away."],
            },
        ],
    }] : []),
    {
        title: "Every day",
        topics: [
            {
                id: "clock", title: "Track your day", about: "One button starts your day and the same button ends it.",
                steps: ["On Home, choose Clock in when you start.", "Going for lunch or a coffee? Choose Take a break, then Back to work when you return.", "Choose Clock out at the end of the day. If you're on a break, that ends too."],
                notes: [`The moon at the top right lights up as you work and is full after ${hoursPerDay} hours. A green dot means you're working, and amber means you're on a break.`, `Breaks ${paidBreaks ? "count" : "don't count"} towards your hours.`, "Choose the moon on any page to come back to your day. You can also drag it, just for fun.", "Forgot to clock out? Ask your manager or HR to correct it."],
                open: { href: "/", label: "Go to your day" },
            },
            {
                id: "leave", title: "Ask for time off", about: "Your balance is on the Leave page.",
                steps: ["Open Leave and choose Request leave.", "Pick the type, your first day and your last day. Add a reason if you like.", "Send it. You'll see it under Your requests until someone decides."],
                notes: ["Weekends and public holidays aren't counted.", "If your leave runs into the next year, send one request for each year.", "You can cancel a request until the leave starts."],
                open: { href: "/leave", label: "Open leave" },
            },
            {
                id: "documents", title: "Find and add documents", about: "Company is for policies everyone can read. Yours holds your own files.",
                steps: ["Open Documents and choose a folder.", "To add a file of your own, open Yours and choose Add document."],
                notes: ["Only you and HR can see your files. Your manager can't.", "Files can be PDF, Word, JPG, PNG or WebP, up to 4 MB each."],
                open: { href: "/documents", label: "Open documents" },
            },
            {
                id: "joining", title: "If you've just joined", about: "Your steps are on Home, under To do.",
                steps: ["Work through them from the top. Each shows when it's due.", "Choose Mark as done, or Upload file if the step asks for one."],
            },
        ],
    },
    ...(isManager(viewer) ? [{
        title: "Looking after people",
        topics: [
            {
                id: "approve", title: "Approve leave", about: "A number beside Leave in the menu means requests are waiting for you.",
                steps: ["Open Leave and look under Waiting for you.", "Choose Approve or Decline."],
                notes: isAdmin(viewer) ? undefined : ["You can't decide your own requests."],
                open: { href: "/leave", label: "Review requests" },
            },
            {
                id: "correct", title: "Fix someone's time", about: "For when they forgot to clock in or out.",
                steps: ["Open their page from People and choose See attendance.", "Go to the right week. Choose Correct beside an entry, or Add time for a missing one.", "Say why it changed. The reason is saved with the entry."],
                notes: ["Forgot a break? Choose Add time, then Break. It's taken out of the working time around it.", ...(isHr(viewer) ? ["You can download everyone's hours as a CSV file at the bottom of Attendance."] : [])],
            },
            {
                id: "onboard", title: "Help someone settle in", about: "Your part of their checklist is on Home and on Onboarding.",
                steps: ["Open Onboarding to see how far each new person is.", "Finish the steps under Waiting for you."],
                open: { href: "/onboarding", label: "Open onboarding" },
            },
        ],
    }] : []),
    {
        title: "Your account",
        topics: [
            {
                id: "sign-in", title: "Sign in without a password", about: "There are no passwords here. Use a passkey or an email link.",
                steps: ["Open your account by choosing your name in the menu.", "Choose Add a passkey and confirm with your fingerprint, face or screen lock.", "Next time, choose Use a passkey on the sign-in page."],
                notes: ["On a new device, ask for an email link. It works once and lasts 15 minutes."],
                open: { href: "/account", label: "Open your account" },
            },
            {
                id: "get-around", title: "Get around faster", about: "A few things worth knowing.",
                steps: [],
                notes: ["Press Ctrl K, or Cmd K on a Mac, to jump to any page or person.", "Fold the menu with the button beside the logo.", "Switch between light, dark and your device's setting at the bottom of the menu."],
            },
        ],
    },
    ...(isAdmin(viewer) ? [{
        title: "For admins",
        topics: [
            {
                id: "access", title: "Decide who can do what", about: "Set someone's access from Edit in the Job section of their page.",
                steps: [],
                notes: ["Employee: their own time, leave and documents, and the people directory.", "Manager: anyone with people reporting to them. They also see their team's time and leave.", "HR: everyone's records, plus leave types, holidays and departments.", "Admin: everything, including company settings and the audit log.", "There's always at least one admin, so add a second in case you're away."],
            },
            {
                id: "audit", title: "See who changed what", about: "The audit log keeps changes to records, time and leave, with who made them and when.",
                steps: [], open: { href: "/audit", label: "Open the audit log" },
            },
        ],
    }] : []),
];

export default async function ManualPage() {
    const viewer = await requireViewer();
    const parts = chapters(viewer, await getCompany());
    return (
        <>
            <PageHeader title="User manual" description="How to do everything you have access to." />
            <div className="grid items-start gap-7 xl:grid-cols-[17rem_1fr]">
                <nav aria-label="In this manual" className="pane p-5 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto">
                    <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-1">
                        {parts.map(({ title, topics }) => (
                            <div key={title}>
                                <h2 className="px-3 text-sm font-semibold text-primary">{title}</h2>
                                <ul className="mt-1.5">
                                    {topics.map((topic) => <li key={topic.id}><Link href={`#${topic.id}`} className="block rounded-full px-3 py-1.5 text-sm text-tertiary outline-focus-ring transition hover:bg-secondary_hover hover:text-primary focus-visible:outline-2">{topic.title}</Link></li>)}
                                </ul>
                            </div>
                        ))}
                    </div>
                </nav>
                <div className="flex min-w-0 flex-col gap-12">
                    {parts.map(({ title, topics }) => (
                        <section key={title} className="flex flex-col gap-5">
                            <h2 className="text-display-xs font-semibold tracking-tight text-primary">{title}</h2>
                            <div className="grid gap-5 min-[1500px]:grid-cols-2">
                                {topics.map((topic) => (
                                    <article key={topic.id} id={topic.id} className="flex scroll-mt-6 flex-col pane p-6 outline-focus-ring target:outline-2 sm:p-7">
                                        <h3 className="text-xl font-semibold tracking-tight text-primary">{topic.title}</h3>
                                        <p className="mt-1 text-md text-tertiary">{topic.about}</p>
                                        {topic.steps.length > 0 && (
                                            <ol className="mt-5 flex flex-col gap-3.5">
                                                {topic.steps.map((step, index) => (
                                                    <li key={step} className="flex gap-3.5 text-md text-primary"><span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full pill-glass text-sm font-semibold tabular-nums">{index + 1}</span><span className="max-w-[65ch] pt-0.5">{step}</span></li>
                                                ))}
                                            </ol>
                                        )}
                                        {topic.notes && (
                                            <ul className="mt-5 flex flex-col gap-2 rounded-2xl well px-5 py-4 text-sm text-secondary">
                                                {topic.notes.map((note) => <li key={note} className="max-w-[75ch]">{note}</li>)}
                                            </ul>
                                        )}
                                        {topic.open && <div className="mt-auto pt-6"><Button href={topic.open.href} size="sm" color="secondary">{topic.open.label}</Button></div>}
                                    </article>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            </div>
        </>
    );
}
