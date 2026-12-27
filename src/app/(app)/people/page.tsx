import type { Metadata } from "next";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { Plus } from "@untitledui/icons/Plus";
import { Face } from "@/components/app/face";
import { Link } from "@/components/app/link";
import { PageHeader, RoleBadge } from "@/components/app/page";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import { fullName } from "@/lib/audit";
import { isId } from "@/lib/form";
import { isHr } from "@/lib/permissions";
import { allDepartments } from "@/lib/queries";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "People" };

const PAGE = 60;

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const viewer = await requireViewer();
    const params = await searchParams;
    const q = typeof params.q === "string" ? params.q.replaceAll("\0", "").trim().slice(0, 100) : "";
    const department = isId(params.department) ? params.department : "";
    const status = isHr(viewer) && params.status === "left" ? "left" : "active";
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const [groups, rows] = await Promise.all([
        allDepartments(),
        db.select({ person: employees, department: departments.name }).from(employees).leftJoin(departments, eq(departments.id, employees.departmentId))
            .where(and(
                eq(employees.status, status),
                department ? eq(employees.departmentId, department) : undefined,
                q ? or(ilike(sql`${employees.firstName} || ' ' || ${employees.lastName}`, like), ilike(employees.email, like), ilike(employees.jobTitle, like)) : undefined,
            )).orderBy(asc(employees.firstName), asc(employees.lastName)),
    ]);
    const shown = Math.max(PAGE, Math.trunc(Number(params.show)) || 0);
    const more = `/people?${new URLSearchParams({ q, department, status, show: String(shown + PAGE) })}`;
    return (
        <>
            <PageHeader title="People">{isHr(viewer) && <Button href="/people/new" size="md" iconLeading={<Plus data-icon />}>Add a person</Button>}</PageHeader>
            <form className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <Input label="Search" name="q" type="search" defaultValue={q} placeholder="Name, email or job title" className="sm:max-w-80" />
                <NativeSelect label="Department" name="department" defaultValue={department} className="sm:max-w-52" options={[{ label: "All departments", value: "" }, ...groups.map((g) => ({ label: g.name, value: g.id }))]} />
                {isHr(viewer) && <NativeSelect label="Show" name="status" defaultValue={status} className="sm:max-w-44" options={[{ label: "Working here", value: "active" }, { label: "Left", value: "left" }]} />}
                <Button type="submit" size="md" color="secondary">Search</Button>
            </form>
            <p className="-mb-3 text-sm text-tertiary" role="status">{rows.length} {rows.length === 1 ? "person" : "people"}</p>
            {rows.length ? (
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
                    {rows.slice(0, shown).map(({ person, department }) => (
                        <li key={person.id}>
                            <Link href={`/people/${person.id}`} className="flex h-full items-start gap-4 pane p-5 outline-focus-ring transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 motion-reduce:hover:translate-y-0">
                                <Face person={person} size="lg" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-md font-semibold text-primary">{fullName(person)}</span>
                                    <span className="block truncate text-sm text-secondary">{person.jobTitle}</span>
                                    <span className="mt-2 block truncate text-sm text-tertiary">{person.email}</span>
                                    <span className="mt-3 flex flex-wrap gap-1.5 empty:hidden">
                                        {department && <Badge type="pill-color" size="sm" color="gray">{department}</Badge>}<RoleBadge role={person.role} />{isHr(viewer) && !person.userId && person.status === "active" && <Badge type="pill-color" size="sm" color="warning">Not invited</Badge>}
                                    </span>
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : <p className="pane px-6 py-12 text-center text-md text-tertiary">Nobody matches. Try a shorter search or another department.</p>}
            {rows.length > shown && <Button href={more} size="md" color="secondary" className="self-center">Show more</Button>}
        </>
    );
}
