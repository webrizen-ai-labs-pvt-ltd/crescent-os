import type { Company, Employee, Meeting, OnboardingStep, Task } from "@/db/schema";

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
    /** Offered while typing. Anything else is fine too. */
    suggest?: string[];
    autoComplete?: string;
    /** Filled in to begin with. */
    start?: string;
    /** Begin with the answer to an earlier question. */
    copy?: string;
    /** Skip it when an earlier answer has this value. */
    unless?: { name: string; is: string };
    /** Ask it only when an earlier answer has this value. */
    when?: { name: string; is: string };
};

export const roleLabel = { admin: "Admin", hr: "HR", employee: "Employee" } as const;
export const employmentLabel = { full_time: "Full time", part_time: "Part time", contractor: "Contractor", intern: "Intern" } as const;
export const assignersLabel = { hr: "Only HR and admins", managers: "Managers, for their team", everyone: "Everyone" } as const;
export const audienceLabel = { people: "People I pick", team: "My whole team", department: "A department", everyone: "Everyone" } as const;
export const repeatsLabel = { once: "Just once", daily: "Every working day", weekly: "Every week", fortnightly: "Every two weeks", monthly: "Every month" } as const;
export const ownerLabel = { person: "New person", manager: "Manager", hr: "HR" } as const;
const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export const setupQuestions: Question[] = [
    { name: "token", label: "Setup code", ask: "What's your setup code?", hint: "You chose it while installing. It's called SETUP_TOKEN in your server settings.", type: "password", max: 500 },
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
        ...(canSetRole ? [{ name: "role", label: "Access", ask: "How much access should {firstName} have?", hint: "HR manages people and leave. Admins can also change company settings and read the audit log.", type: "choice", options: options(roleLabel) }, { name: "canAssign", label: "Gives work to anyone", ask: "Can {firstName} give work to anyone in the company?", hint: "Useful for project leads. They'll see everyone's tasks. HR and admins always can.", type: "yesno" }] satisfies Question[] : []),
        ...(person ? [] : [
            { name: "invite", label: "Invite", ask: "Shall I email {firstName} an invite now?", hint: "You can also do it later from their page.", type: "yesno" },
            { name: "onboard", label: "Onboarding", ask: "Start the onboarding checklist too?", hint: "It gives steps to {firstName}, their manager and HR.", type: "yesno" },
        ] satisfies Question[]),
    ];
}

export const jobAnswers = (person: Employee): Answers => ({
    firstName: person.firstName, lastName: person.lastName, email: person.email, jobTitle: person.jobTitle, departmentId: person.departmentId ?? "", managerId: person.managerId ?? "",
    employmentType: person.employmentType, startDate: person.startDate, role: person.role, canAssign: person.canAssign ? "on" : "",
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
    { name: "taskAssigners", label: "Who can give work", ask: "Who can give work to others?", hint: "Whoever can give someone work also sees their tasks. You can also allow one person, from their page.", type: "choice", options: options(assignersLabel) },
];

export const companyAnswers = (company: Company): Answers => ({ name: company.name, timezone: company.timezone, hoursPerDay: String(company.hoursPerDay), workDays: week.map(({ value }) => value).filter((value) => company.workDays.includes(Number(value))), paidBreaks: company.paidBreaks ? "on" : "", taskAssigners: company.taskAssigners });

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

/** `people` asks who it is for. `own` is for someone adding a task to their own list. */
export const taskQuestions = ({ people, own, projects, due }: { people?: { id: string; name: string }[]; own?: boolean; projects: string[]; due?: string }): Question[] => [
    ...(people ? [{ name: "employeeId", label: "Responsible", ask: "Who is this for?", hint: "One person is responsible, even if others help.", type: "choice", options: people.map(({ id, name }) => ({ value: id, label: name })) } satisfies Question] : []),
    { name: "title", label: "Task", ask: "What needs to be done?", placeholder: "Prepare the client demo" },
    { name: "deliverable", label: "Done when", ask: "How will you both know it's finished?", hint: "Describe the result, not the effort.", type: "textarea", placeholder: "A 10 minute demo that runs on the staging site", optional: own },
    { name: "dueDate", label: "Due", ask: "When is it due?", hint: "It shows up in that week's plan.", type: "date", start: due },
    { name: "project", label: "Project", ask: "Is it part of a project?", hint: "Pick one or type a new name.", max: 60, optional: true, suggest: projects },
    { name: "link", label: "Link", ask: "Is there a link that helps?", hint: "A document, design or ticket.", placeholder: "https://", max: 500, optional: true },
];

export const taskAnswers = (task: Task): Answers => ({ title: task.title, deliverable: task.deliverable ?? "", dueDate: task.dueDate, project: task.project ?? "", link: task.link ?? "" });

export const meetingQuestions = ({ audiences, people, departments, start, organiser }: { audiences: Meeting["audience"][]; people: { id: string; name: string }[]; departments: { id: string; name: string }[]; start: string; organiser?: string }): Question[] => [
    { name: "title", label: "Name", ask: "What's this meeting called?", placeholder: "Weekly technical meeting", max: 100 },
    { name: "audience", label: "Who comes", ask: "Who should be there?", hint: "Teams and departments keep themselves up to date when people join or leave.", type: "choice", options: audiences.map((value) => ({ value, label: value === "team" && organiser ? `${organiser}'s whole team` : audienceLabel[value] })) },
    { name: "departmentId", label: "Department", ask: "Which department?", type: "choice", options: departments.map(({ id, name }) => ({ value: id, label: name })), when: { name: "audience", is: "department" } },
    { name: "peopleIds", label: "People", ask: "Who do you want there?", type: "many", options: people.map(({ id, name }) => ({ value: id, label: name })), when: { name: "audience", is: "people" } },
    { name: "repeats", label: "Repeats", ask: "How often?", type: "choice", options: options(repeatsLabel) },
    { name: "startDate", label: "First one", ask: "When is the first one?", hint: "It keeps the same day after that.", type: "date", start },
    { name: "time", label: "Time", ask: "What time?", hint: "In the company's time zone.", type: "time", start: "16:00" },
    { name: "minutes", label: "Length", ask: "How long?", type: "choice", options: ["15", "30", "45", "60", "90", "120"].map((value) => ({ value, label: `${value} minutes` })) },
    { name: "showWork", label: "Tasks in the agenda", ask: "Shall I build the agenda from everyone's tasks?", hint: "Everyone there will see what's done, late, stuck and due next. Choose No for private talks.", type: "yesno" },
    { name: "link", label: "Video link", ask: "Is there a video link?", hint: "Google Meet, Zoom, Teams or any other.", placeholder: "https://", max: 500, optional: true },
];

export const meetingAnswers = (meeting: Meeting, peopleIds: string[], next: string | null): Answers => ({
    title: meeting.title, audience: meeting.audience, ...(meeting.departmentId && { departmentId: meeting.departmentId }), ...(peopleIds.length && { peopleIds }), repeats: meeting.repeats,
    startDate: next ?? meeting.startDate, time: meeting.time, minutes: String(meeting.minutes), showWork: meeting.showWork ? "on" : "", link: meeting.link ?? "",
});

export const mailQuestions: Question[] = [
    { name: "provider", label: "Provider", ask: "Who sends your email?", hint: "Any provider with SMTP works.", type: "choice", options: options({ google: "Gmail or Google Workspace", resend: "Resend", other: "Another provider" }) },
    { name: "host", label: "Mail server", ask: "What's the name of the mail server?", hint: "Your provider's help pages list it as the SMTP server.", placeholder: "smtp.example.com", max: 253, when: { name: "provider", is: "other" } },
    { name: "port", label: "Port", ask: "Which port?", hint: "587 is the usual one.", type: "choice", options: ["587", "465", "2525", "25"].map((value) => ({ value, label: value })), when: { name: "provider", is: "other" } },
    { name: "username", label: "Address", ask: "What's your Google email address?", type: "email", max: 254, when: { name: "provider", is: "google" } },
    { name: "password", label: "App password", ask: "What's the app password?", hint: "Your normal password won't work. Make one at myaccount.google.com/apppasswords. Google asks for 2-Step Verification first.", type: "password", max: 500, when: { name: "provider", is: "google" } },
    { name: "password", label: "API key", ask: "What's your Resend API key?", hint: "It starts with re_. Verify your domain with Resend first.", type: "password", max: 500, when: { name: "provider", is: "resend" } },
    { name: "username", label: "Username", ask: "What's the username?", hint: "Often your full email address. Skip it if the server doesn't need one.", max: 254, optional: true, when: { name: "provider", is: "other" } },
    { name: "password", label: "Password", ask: "And the password?", type: "password", max: 500, optional: true, when: { name: "provider", is: "other" } },
    { name: "sender", label: "Sent from", ask: "Which address should emails come from?", hint: "It has to belong to your account with the provider.", type: "email", max: 254, copy: "username" },
];
