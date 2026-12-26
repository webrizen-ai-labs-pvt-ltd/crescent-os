import type { Company, Employee, OnboardingStep } from "@/db/schema";

export type Answers = Record<string, string | string[]>;
export type Question = {
    name: string;
    /** How the chat asks it. `{name}` is replaced by an earlier answer. */
    ask: string;
    /** Short name for the overview. */
    label: string;
    type?: "text" | "email" | "tel" | "password" | "number" | "date" | "time" | "textarea" | "choice" | "many" | "yesno" | "timezone";
    options?: { value: string; label: string }[];
    optional?: boolean;
    hint?: string;
    placeholder?: string;
    max?: number;
    autoComplete?: string;
    /** Filled in to begin with. */
    start?: string;
    /** Begin with the answer to an earlier question. */
    copy?: string;
    /** Skip it when an earlier answer has this value. */
    unless?: { name: string; is: string };
};

export const roleLabel = { admin: "Admin", hr: "HR", employee: "Employee" } as const;
export const employmentLabel = { full_time: "Full time", part_time: "Part time", contractor: "Contractor", intern: "Intern" } as const;
export const ownerLabel = { person: "New person", manager: "Manager", hr: "HR" } as const;
const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export const setupQuestions: Question[] = [
    { name: "token", label: "Setup token", ask: "What's your setup token?", hint: "It's the SETUP_TOKEN value from your server settings.", type: "password", max: 500 },
    { name: "companyName", label: "Company", ask: "Thanks. What's your company called?", autoComplete: "organization" },
    { name: "timezone", label: "Time zone", ask: "Which time zone does {companyName} work in?", type: "timezone" },
    { name: "firstName", label: "First name", ask: "Now about you. What's your first name?", max: 60, autoComplete: "given-name" },
    { name: "lastName", label: "Last name", ask: "And your last name, {firstName}?", max: 60, autoComplete: "family-name" },
    { name: "jobTitle", label: "Job title", ask: "What's your job title?", autoComplete: "organization-title" },
    { name: "email", label: "Work email", ask: "Last one. What's your work email?", hint: "You'll sign in with it.", type: "email", max: 254, autoComplete: "email" },
];

export function jobQuestions({ person, people, departments, canSetRole, today }: { person?: Employee; people: Employee[]; departments: { id: string; name: string }[]; canSetRole: boolean; today: string }): Question[] {
    const managers = people.filter((one) => one.id !== person?.id);
    return [
        { name: "firstName", label: "First name", ask: person ? "What's their first name?" : "Who's joining? Start with their first name.", max: 60 },
        { name: "lastName", label: "Last name", ask: "And {firstName}'s last name?", max: 60 },
        { name: "email", label: "Work email", ask: "What's {firstName}'s work email?", hint: person?.userId ? "They sign in with this. Changing it signs them out." : "They'll sign in with it.", type: "email", max: 254 },
        { name: "jobTitle", label: "Job title", ask: "What will {firstName} do? Give me a job title." },
        ...(departments.length ? [{ name: "departmentId", label: "Department", ask: "Which department is {firstName} in?", type: "choice", optional: true, options: [...departments.map(({ id, name }) => ({ value: id, label: name })), { value: "", label: "None" }] } satisfies Question] : []),
        ...(managers.length ? [{ name: "managerId", label: "Manager", ask: "Who does {firstName} report to?", hint: "They approve leave and time changes.", type: "choice", optional: true, options: [...managers.map((one) => ({ value: one.id, label: `${one.firstName} ${one.lastName}` })), { value: "", label: "Nobody" }] } satisfies Question] : []),
        { name: "employmentType", label: "Employment type", ask: "How is {firstName} employed?", type: "choice", options: options(employmentLabel) },
        { name: "startDate", label: "Start date", ask: "When does {firstName} start?", type: "date", start: today },
        ...(canSetRole ? [{ name: "role", label: "Access", ask: "How much access should {firstName} have?", hint: "HR manages people and leave. Admins can also change company settings and read the audit log.", type: "choice", options: options(roleLabel) } satisfies Question] : []),
        ...(person ? [] : [
            { name: "invite", label: "Invite", ask: "Shall I email {firstName} an invite now?", hint: "You can also do it later from their page.", type: "yesno" },
            { name: "onboard", label: "Onboarding", ask: "Start the onboarding checklist too?", hint: "It gives steps to {firstName}, their manager and HR.", type: "yesno" },
        ] satisfies Question[]),
    ];
}

export const jobAnswers = (person: Employee): Answers => ({
    firstName: person.firstName, lastName: person.lastName, email: person.email, jobTitle: person.jobTitle, departmentId: person.departmentId ?? "", managerId: person.managerId ?? "",
    employmentType: person.employmentType, startDate: person.startDate, role: person.role,
});

export const detailQuestions: Question[] = [
    { name: "phone", label: "Phone", ask: "What's the best phone number?", hint: "Everyone at work can see it.", type: "tel", max: 40, optional: true },
    { name: "personalEmail", label: "Personal email", ask: "What's the personal email address?", type: "email", max: 254, optional: true },
    { name: "address", label: "Home address", ask: "What's the home address?", type: "textarea", optional: true },
    { name: "emergencyName", label: "Emergency contact", ask: "Who should we call in an emergency?", optional: true },
    { name: "emergencyPhone", label: "Emergency phone", ask: "And what's their phone number?", type: "tel", max: 40, optional: true },
];

export const detailAnswers = (person: Employee): Answers => ({
    phone: person.phone ?? "", personalEmail: person.personalEmail ?? "", address: person.address ?? "", emergencyName: person.emergencyName ?? "", emergencyPhone: person.emergencyPhone ?? "",
});

export const leaveQuestions = (types: { id: string; name: string }[], today: string): Question[] => [
    { name: "typeId", label: "Type", ask: "What kind of leave do you need?", type: "choice", options: types.map(({ id, name }) => ({ value: id, label: name })) },
    { name: "startDate", label: "First day", ask: "What's your first day off?", type: "date", start: today },
    { name: "endDate", label: "Last day", ask: "And your last day off?", hint: "Weekends and public holidays aren't counted.", type: "date", copy: "startDate" },
    { name: "reason", label: "Reason", ask: "Anything you'd like to add?", hint: "Your manager and HR can read this.", type: "textarea", optional: true },
];

export const timeQuestions = (date: string): Question[] => [
    { name: "kind", label: "Type", ask: "Is this work or a break?", hint: "A break added inside working time splits it for you.", type: "choice", options: [{ value: "work", label: "Work" }, { value: "break", label: "Break" }] },
    { name: "date", label: "Date", ask: "Which day is this for?", type: "date", start: date },
    { name: "start", label: "Start", ask: "When did it start?", type: "time", start: "09:00" },
    { name: "end", label: "End", ask: "And when did it end?", hint: "An end before the start counts as the next day.", type: "time", start: "17:00" },
    { name: "note", label: "Reason", ask: "Why is this being added or changed?", placeholder: "Forgot to clock out", max: 500 },
];

const week = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]].map(([value, label]) => ({ value, label }));

export const companyQuestions: Question[] = [
    { name: "name", label: "Name", ask: "What's the company called?" },
    { name: "timezone", label: "Time zone", ask: "Which time zone do you work in?", type: "timezone" },
    { name: "hoursPerDay", label: "Hours in a working day", ask: "How many hours are in a working day?", type: "number" },
    { name: "workDays", label: "Working days", ask: "Which days do you work?", type: "many", options: week },
    { name: "paidBreaks", label: "Paid breaks", ask: "Do breaks count as worked time?", hint: "This applies to breaks from now on. Past ones stay as they were.", type: "yesno" },
];

export const companyAnswers = (company: Company): Answers => ({ name: company.name, timezone: company.timezone, hoursPerDay: String(company.hoursPerDay), workDays: week.map(({ value }) => value).filter((value) => company.workDays.includes(Number(value))), paidBreaks: company.paidBreaks ? "on" : "" });

/** `today` asks for a date instead of a number of days, for a step that is for one person only. */
export const stepQuestions = (today?: string): Question[] => [
    { name: "title", label: "What needs to be done", ask: "What needs to be done?", placeholder: "Order a badge" },
    { name: "details", label: "Details", ask: "Any details that would help?", type: "textarea", optional: true },
    { name: "owner", label: "Who does it", ask: "Who does it?", type: "choice", options: options(ownerLabel) },
    today
        ? { name: "dueDate", label: "Due", ask: "When is it due?", type: "date", start: today }
        : { name: "dueDays", label: "Days after the start date", ask: "How many days after the start date is it due?", hint: "0 is the first day. Use -3 for three days before.", type: "number", start: "0" },
    { name: "needsFile", label: "Asks for a file", ask: "Should they upload a file to finish it?", hint: "It's saved to the new person's documents.", type: "yesno", unless: { name: "owner", is: "manager" } },
];

export const stepAnswers = (step: OnboardingStep): Answers => ({ title: step.title, details: step.details ?? "", owner: step.owner, dueDays: String(step.dueDays), needsFile: step.needsFile ? "on" : "" });
