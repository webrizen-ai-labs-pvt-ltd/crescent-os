import type { ReactNode } from "react";
import { Badge, BadgeWithDot } from "@/components/base/badges/badges";
import type { Employee, LeaveStatus } from "@/db/schema";
import { roleLabel } from "@/lib/questions";
import { cx } from "@/utils/cx";
import { Face } from "./face";
import { MoonSpot } from "./moon";

/** `moon` is off where the page gives the moon a bigger spot of its own. */
export const PageHeader = ({ title, description, before, moon = true, children }: { title: string; description?: ReactNode; before?: ReactNode; moon?: boolean; children?: ReactNode }) => (
    <header className={cx("relative flex flex-col justify-center gap-5", moon && "min-h-34 pr-26 md:min-h-46 md:pr-46")}>
        <div className="flex min-w-0 items-center gap-5">
            {before}
            <div className="min-w-0">
                <h1 className="text-display-sm font-semibold break-words text-primary sm:text-display-lg">{title}</h1>
                {description && <p className="mt-1 text-md text-tertiary">{description}</p>}
            </div>
        </div>
        {children && <div className="flex flex-wrap items-start gap-2.5">{children}</div>}
        {moon && <MoonSpot className="absolute top-4 right-1 w-20 md:top-9 md:right-6 md:w-30" />}
    </header>
);

export const Section = ({ title, description, action, className, children }: { title: string; description?: string; action?: ReactNode; className?: string; children: ReactNode }) => (
    <section className={cx("pane p-6", className)}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
                <h2 className="text-lg font-semibold tracking-tight text-primary">{title}</h2>
                {description && <p className="text-sm text-tertiary">{description}</p>}
            </div>
            {action}
        </div>
        {children}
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

/** Responsibilities are written one per line. */
export const Duties = ({ text }: { text: string }) => (
    <ul className="flex flex-wrap gap-2">
        {text.split("\n").map((line) => line.trim()).filter(Boolean).map((line, index) => <li key={index} className="rounded-2xl well px-4 py-2 text-sm font-medium break-words text-primary">{line}</li>)}
    </ul>
);

type Named = Pick<Employee, "firstName" | "lastName">;

export const Person = ({ person, detail }: { person: Named; detail?: ReactNode }) => (
    <span className="flex items-center gap-3">
        <Face person={person} />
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

export const RoleBadge = ({ role }: { role: Employee["role"] }) => (role === "employee" ? null : <Badge type="pill-color" size="sm" color="brand">{roleLabel[role]}</Badge>);
