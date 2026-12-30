import type { Metadata } from "next";
import { Link } from "@/components/app/link";
import { PageHeader } from "@/components/app/page";
import { Button } from "@/components/base/buttons/button";
import type { Company } from "@/db/schema";
import { INVITE_DAYS } from "@/lib/invites";
import { canStartMeeting, hasTeamWork, isAdmin, isHr, isManager, type Viewer } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "User manual" };

type Topic = { id: string; title: string; about: string; steps: string[]; notes?: string[]; open?: { href: string; label: string } };

/** Only what this person can really do, in the order they are likely to need it. */
const chapters = (viewer: Viewer, company: Company): { title: string; topics: Topic[] }[] => {
    const { hoursPerDay, paidBreaks } = company;
    return [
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
                    ...(isAdmin(viewer) ? ["Open Email and choose Connect email. It sends you a test before it saves. Invites and sign-in links need it."] : []),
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
                notes: ["People who reported to them move to their manager, and so do their unfinished tasks and their meetings.", "If they return, open their page and choose Bring back. They can sign in again right away."],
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
                id: "work", title: "Know what to work on", about: "Your tasks for the week are on Home, and Work shows the weeks before and after.",
                steps: ["Start with anything marked late, then go by due date.", "Read Done when. It says what the result should be.", "Choose Start when you begin and Done when it's finished.", "Can't go on? Choose I'm stuck and say what you need. Whoever gave you the task gets an email."],
                notes: ["Add your own tasks from Work. You can change and remove those.", "To change a task someone gave you, talk to them. They can edit it.", "Your manager and HR can see all your tasks."],
                open: { href: "/work", label: "Open your work" },
            },
            {
                id: "meetings", title: "Get ready for a meeting", about: "Today's meetings are on Home. The agenda fills itself from everyone's tasks.",
                steps: ["Open Meetings and choose one.", "Under To talk about, add challenges and questions before it starts.", "During the meeting, anyone can add notes, decisions and action points.", "Choose Add to calendar once to get reminders in your own calendar."],
                notes: ["Action points become tasks, so they show up on that person's Home.", "Use Previous to read what was agreed last time.", "Only people in a meeting can open it. That includes HR and admins."],
                open: { href: "/meetings", label: "Open meetings" },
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
    ...(hasTeamWork(viewer, company) ? [{
        title: "Planning work",
        topics: [
            {
                id: "plan", title: "Plan the week", about: "Do it before the week starts, and everyone finds their tasks when they clock in.",
                steps: ["Open Work, then Team, and choose Next week.", "Choose Give work, or open someone's card to plan just for them.", "Say what needs to be done, how you'll know it's finished and when it's due.", "Name a project to follow it under Projects."],
                notes: ["Cards show who has nothing planned, who is late or stuck, and who is on leave.", "You can plan for new people before they first sign in.", "Someone gets one email an hour at most, however many tasks you give them.", "Unfinished tasks stay under Late until they're done or moved to this week."],
                open: { href: "/work?view=team", label: "Open team work" },
            },
            ...(canStartMeeting(viewer, company) ? [{
                id: "run-meeting", title: "Set up a regular meeting", about: "Any day, any group, as many as you need. A Friday review of the week works well.",
                steps: ["Open Meetings and choose Set up a meeting.", "Say who comes, how often, and when the first one is. The rest follow the same day.", "Add a video link if you meet online."],
                notes: ["New people in a team or department are included from then on.", "Go through Stuck and Late first. That's where a meeting helps most.", "To call off one date, open it and choose Skip. Everyone gets an email. You can put it back from the same place.", "For a private talk, choose No when asked about tasks in the agenda."],
                open: { href: "/meetings", label: "Open meetings" },
            }] : []),
            {
                id: "responsible", title: "Write down who looks after what", about: "For things that never end, such as payroll. Everyone can see them.",
                steps: ["Open someone's page from People.", "Under Responsible for, choose Edit and write one thing per line."],
            },
        ],
    }] : []),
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
                notes: ["Employee: their own time, leave and documents, and the people directory.", "Manager: anyone with people reporting to them. They also see their team's time and leave.", "HR: everyone's records, plus leave types, holidays and departments.", "Admin: everything, including company settings and the audit log.", "Choose who can give work in Settings, under Company. To let just one person give work to anyone, edit the Job section of their page.", "There's always at least one admin, so add a second in case you're away."],
            },
            {
                id: "audit", title: "See who changed what", about: "The audit log keeps changes to records, time and leave, with who made them and when.",
                steps: [], open: { href: "/audit", label: "Open the audit log" },
            },
        ],
    }] : []),
    ];
};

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
