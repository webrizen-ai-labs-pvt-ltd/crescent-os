import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { addDepartment, addHoliday, removeDepartment, removeHoliday, saveCompany, saveLeaveType, sendTestEmail, toggleLeaveType } from "@/actions/settings";
import { ActionButton, ActionForm, FormModal, SubmitButton } from "@/components/app/action-form";
import { PageHeader, Section } from "@/components/app/page";
import { TimezoneSelect } from "@/components/app/timezone-select";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { db } from "@/db";
import { holidays, leaveTypes } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { mailConfigured } from "@/lib/mail";
import { isAdmin, isHr } from "@/lib/permissions";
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

export default async function SettingsPage() {
    const viewer = await requireViewer(isHr);
    const [company, groups, types, days] = await Promise.all([
        getCompany(), allDepartments(), db.select().from(leaveTypes).orderBy(asc(leaveTypes.archived), asc(leaveTypes.name)), db.select().from(holidays).orderBy(asc(holidays.date)),
    ]);
    return (
        <>
            <PageHeader title="Settings" />
            <div className="grid items-start gap-6 lg:grid-cols-2">
                {isAdmin(viewer) && (
                    <Section title="Company">
                        <ActionForm action={saveCompany} className="flex flex-col gap-5">
                            <Input label="Name" name="name" isRequired defaultValue={company.name} />
                            <TimezoneSelect saved={company.timezone} />
                            <Input label="Hours in a working day" name="hoursPerDay" type="number" isRequired defaultValue={String(company.hoursPerDay)} />
                            <fieldset>
                                <legend className="text-sm font-medium text-secondary">Working days</legend>
                                <div className="mt-2 flex flex-wrap gap-4">
                                    {week.map(([value, label]) => <Checkbox key={value} name="workDays" value={String(value)} label={label} defaultSelected={company.workDays.includes(value)} />)}
                                </div>
                            </fieldset>
                            <SubmitButton size="md" className="self-start">Save changes</SubmitButton>
                        </ActionForm>
                    </Section>
                )}
                <Section title="Leave types" action={<FormModal trigger="Add type" color="secondary" title="Add a leave type" action={saveLeaveType} submit="Add type"><TypeFields /></FormModal>}>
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
                </Section>
                <Section title="Departments">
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
                </Section>
                <Section title="Public holidays" description="Not counted when people take leave.">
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
                </Section>
                {isAdmin(viewer) && (
                    <Section title="Email" description={mailConfigured() ? "Connected through your SMTP settings." : "Not set up. Invites and sign-in links are printed in the server log."}>
                        <ActionButton action={sendTestEmail} color="secondary" className="items-start">Send a test email</ActionButton>
                    </Section>
                )}
            </div>
        </>
    );
}
