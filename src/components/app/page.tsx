import type { ReactNode } from "react";
import { Avatar } from "@/components/base/avatar/avatar";
import { Badge, BadgeWithDot } from "@/components/base/badges/badges";
import type { Employee, LeaveStatus } from "@/db/schema";

export const PageHeader = ({ title, description, children }: { title: string; description?: string; children?: ReactNode }) => (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
            <h1 className="text-display-xs font-semibold text-primary">{title}</h1>
            {description && <p className="mt-1 text-md text-tertiary">{description}</p>}
        </div>
        {children && <div className="flex flex-wrap items-start gap-3">{children}</div>}
    </header>
);

export const Section = ({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) => (
    <section className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-secondary px-5 py-4">
            <div>
                <h2 className="text-md font-semibold text-primary">{title}</h2>
                {description && <p className="mt-0.5 text-sm text-tertiary">{description}</p>}
            </div>
            {action}
        </div>
        <div className="p-5">{children}</div>
    </section>
);

export const Facts = ({ items }: { items: [string, ReactNode][] }) => (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {items.map(([term, value]) => (
            <div key={term} className="min-w-0">
                <dt className="text-sm text-tertiary">{term}</dt>
                <dd className="mt-0.5 text-sm font-medium break-words whitespace-pre-line text-primary">{value || "Not added"}</dd>
            </div>
        ))}
    </dl>
);

type Named = Pick<Employee, "firstName" | "lastName">;

export const Person = ({ person, detail }: { person: Named; detail?: ReactNode }) => (
    <span className="flex items-center gap-3">
        <Avatar size="sm" initials={`${person.firstName[0]}${person.lastName[0]}`.toUpperCase()} />
        <span className="min-w-0">
            <span className="block text-sm font-medium text-primary">{person.firstName} {person.lastName}</span>
            {detail && <span className="block text-sm text-tertiary">{detail}</span>}
        </span>
    </span>
);

const statusLook = {
    pending: ["warning", "Waiting"], approved: ["success", "Approved"], declined: ["error", "Declined"], cancelled: ["gray", "Cancelled"],
} as const;

export const LeaveBadge = ({ status }: { status: LeaveStatus }) => (
    <BadgeWithDot type="pill-color" size="sm" color={statusLook[status][0]}>{statusLook[status][1]}</BadgeWithDot>
);

export const roleLabel = { admin: "Admin", hr: "HR", employee: "Employee" } as const;
export const employmentLabel = { full_time: "Full time", part_time: "Part time", contractor: "Contractor", intern: "Intern" } as const;
export const RoleBadge = ({ role }: { role: Employee["role"] }) => (role === "employee" ? null : <Badge type="pill-color" size="sm" color="brand">{roleLabel[role]}</Badge>);
