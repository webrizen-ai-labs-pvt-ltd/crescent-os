import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { addDepartment, addHoliday, removeDepartment, removeHoliday, removeMail, saveCompany, saveLeaveType, sendTestEmail, toggleLeaveType } from "@/actions/settings";
import { ActionButton, ActionForm, FormModal, SubmitButton } from "@/components/app/action-form";
import { ChatModal } from "@/components/app/chat-form";
import { ConnectMail } from "@/components/app/connect-mail";
import { LiveLight } from "@/components/app/live-light";
import { Facts, PageHeader, Section } from "@/components/app/page";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { db } from "@/db";
import { holidays, leaveTypes } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { findMail } from "@/lib/mail";
import { isAdmin, isHr } from "@/lib/permissions";
import { assignersLabel, companyAnswers, companyQuestions } from "@/lib/questions";
import { allDepartments } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

const week = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]] as const;
const list = "divide-y divide-secondary";
const row = "flex items-center justify-between gap-3 py-2.5 first:pt-0";

const TypeFields = ({ type }: { type?: typeof leaveTypes.$inferSelect }) => (
    <>
        {type && <input type="hidden" name="id" value={type.id} />}
        <Input label="Name" name="name" isRequired defaultValue={type?.name} />
        <Input label="Working days per year" name="daysPerYear" type="number" defaultValue={type?.daysPerYear?.toString() ?? ""} hint="Leave empty for no limit." />
    </>
);

const mailText = {
    server: "Set in your server settings. Change it there.",
    app: "Connected. Invites, sign-in links and notices go out from here.",
    locked: "Your setup code changed, so the saved password can't be read any more. Connect email again.",
    none: "Not connected yet. People need email to get their invite and to sign in on a new device.",
} as const;

const topicLabel = { company: "Company", leave: "Leave types", holidays: "Holidays", departments: "Departments", email: "Email" } as const;
const topics = ["company", "leave", "holidays", "departments", "email"] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ section?: string | string[] }> }) {
    const viewer = await requireViewer(isHr);
    const { section } = await searchParams;
    const topic = topics.find((name) => name === section) ?? (isAdmin(viewer) ? "company" : "leave");
    const [mail, company, groups, types, days] = await Promise.all([
        findMail(), getCompany(), allDepartments(), db.select().from(leaveTypes).orderBy(asc(leaveTypes.archived), asc(leaveTypes.name)), db.select().from(holidays).orderBy(asc(holidays.date)),
    ]);
    return (
        <>
            <PageHeader title="Settings" />
            <nav aria-label="Settings" className="flex flex-wrap gap-2 lg:hidden">
                {topics.filter((name) => isAdmin(viewer) || (name !== "company" && name !== "email")).map((name) => <Button key={name} href={`/settings?section=${name}`} size="sm" color={name === topic ? "primary" : "secondary"}>{topicLabel[name]}</Button>)}
            </nav>
            <div>
                {topic === "company" && isAdmin(viewer) && (
                    <div className="grid gap-7 lg:grid-cols-[1.4fr_1fr]">
                    <Section title="Company" action={<ChatModal trigger="Edit" color="secondary" title="Edit company" action={saveCompany} submit="Save changes" known={companyAnswers(company)} intro="Here's how things are set. Tap anything to change it." questions={companyQuestions} />}>
                        <Facts items={[["Name", company.name], ["Time zone", company.timezone.replaceAll("_", " ")], ["Hours in a working day", String(company.hoursPerDay)], ["Working days", week.filter(([day]) => company.workDays.includes(day)).map(([, label]) => label).join(", ")], ["Breaks", company.paidBreaks ? "Paid" : "Unpaid"], ["Who can give work", assignersLabel[company.taskAssigners]]]} />
                    </Section>
                        <div aria-hidden="true" className="relative isolate flex min-h-72 items-center justify-center overflow-hidden rounded-[1.75rem] p-8">
                            <LiveLight art="silver" className="absolute inset-0 -z-1" />
                            <p className="max-w-full truncate rounded-full bg-white/70 px-8 py-4 text-display-xs font-semibold tracking-tight text-neutral-950 shadow-[inset_0_0_0_1px_rgb(255_255_255/.95),0_24px_40px_-18px_rgb(10_10_20/.7)] backdrop-blur-xl">{company.name}</p>
                        </div>
                    </div>
                )}
                {topic === "leave" && <Section title="Leave types" action={<FormModal trigger="Add type" color="secondary" title="Add a leave type" action={saveLeaveType} submit="Add type"><TypeFields /></FormModal>}>
                    <ul className={list}>
                        {types.map((type) => (
                            <li key={type.id} className={row}>
                                <span className="text-sm"><span className="font-medium text-primary">{type.name}</span><span className="block text-tertiary">{type.archived ? "Archived" : type.daysPerYear === null ? "No limit" : `${type.daysPerYear} days a year`}</span></span>
                                <span className="flex gap-1">
                                    <FormModal trigger="Edit" color="tertiary" title="Edit leave type" action={saveLeaveType} submit="Save changes"><TypeFields type={type} /></FormModal>
                                    <ActionButton action={toggleLeaveType} fields={{ id: type.id, archived: String(!type.archived) }} color="tertiary">{type.archived ? "Restore" : "Archive"}</ActionButton>
                                </span>
                            </li>
                        ))}
                    </ul>
                </Section>}
                {topic === "departments" && <Section title="Departments">
                    <ActionForm action={addDepartment} resetOnDone className="mb-5 flex flex-wrap items-end gap-3">
                        <Input label="New department" name="name" isRequired hideRequiredIndicator className="max-w-64" />
                        <SubmitButton size="md" color="secondary">Add</SubmitButton>
                    </ActionForm>
                    <ul className={list}>
                        {groups.map((group) => (
                            <li key={group.id} className={row}>
                                <span className="text-sm font-medium text-primary">{group.name}</span>
                                <FormModal trigger="Remove" color="tertiary-destructive" danger title={`Remove ${group.name}?`} description="People in it stay, with no department." action={removeDepartment} submit="Remove department"><input type="hidden" name="id" value={group.id} /></FormModal>
                            </li>
                        ))}
                    </ul>
                </Section>}
                {topic === "holidays" && <Section title="Public holidays" description="Not counted when people take leave.">
                    <ActionForm action={addHoliday} resetOnDone className="mb-5 flex flex-wrap items-end gap-3">
                        <Input label="Holiday" name="name" isRequired hideRequiredIndicator className="max-w-48" />
                        <Input label="Date" name="date" type="date" isRequired hideRequiredIndicator className="max-w-44" />
                        <SubmitButton size="md" color="secondary">Add</SubmitButton>
                    </ActionForm>
                    <ul className={list}>
                        {days.map((day) => (
                            <li key={day.date} className={row}>
                                <span className="text-sm"><span className="font-medium text-primary">{day.name}</span><span className="block text-tertiary">{formatDate(day.date)}</span></span>
                                <ActionButton action={removeHoliday} fields={{ date: day.date }} color="tertiary-destructive">Remove</ActionButton>
                            </li>
                        ))}
                    </ul>
                </Section>}
                {topic === "email" && isAdmin(viewer) && (
                    <Section title="Email" description={mailText[mail.source]} action={mail.source !== "server" && <ConnectMail again={mail.source === "app"} />}>
                        {mail.server && (
                            <>
                                <Facts items={[["Mail server", `${mail.server.host}, port ${mail.server.port}`], ["Sent from", typeof mail.server.from === "string" ? mail.server.from : mail.server.from.address]]} />
                                <div className="mt-6 flex flex-wrap gap-2">
                                    <ActionButton action={sendTestEmail} color="secondary">Send a test email</ActionButton>
                                    {mail.source === "app" && <FormModal trigger="Disconnect" color="secondary-destructive" danger title="Disconnect email?" description="Nobody can get an invite or a sign-in link until you connect it again. People with a passkey can still sign in." action={removeMail} submit="Disconnect" />}
                                </div>
                            </>
                        )}
                    </Section>
                )}
            </div>
        </>
    );
}
