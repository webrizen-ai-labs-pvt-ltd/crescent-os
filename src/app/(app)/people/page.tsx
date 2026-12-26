import type { Metadata } from "next";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { Plus } from "@untitledui/icons/Plus";
import { DataTable } from "@/components/app/data-table";
import { PageHeader, Person, RoleBadge } from "@/components/app/page";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import { isHr } from "@/lib/permissions";
import { allDepartments } from "@/lib/queries";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "People" };

const uuid = /^[0-9a-f-]{36}$/i;

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const viewer = await requireViewer();
    const params = await searchParams;
    const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
    const department = typeof params.department === "string" && uuid.test(params.department) ? params.department : "";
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
    return (
        <>
            <PageHeader title="People">{isHr(viewer) && <Button href="/people/new" size="md" iconLeading={<Plus data-icon />}>Add a person</Button>}</PageHeader>
            <form className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <Input label="Search" name="q" type="search" defaultValue={q} placeholder="Name, email or job title" className="sm:max-w-80" />
                <NativeSelect label="Department" name="department" defaultValue={department} className="sm:max-w-52" options={[{ label: "All departments", value: "" }, ...groups.map((g) => ({ label: g.name, value: g.id }))]} />
                {isHr(viewer) && <NativeSelect label="Show" name="status" defaultValue={status} className="sm:max-w-44" options={[{ label: "Working here", value: "active" }, { label: "Left", value: "left" }]} />}
                <Button type="submit" size="md" color="secondary">Search</Button>
            </form>
            <DataTable title={`${rows.length} ${rows.length === 1 ? "person" : "people"}`} columns={["Name", "Job title", "Department", "Email"]} empty="Nobody matches. Try a shorter search or another department."
                rows={rows.map(({ person, department }) => ({
                    id: person.id, href: `/people/${person.id}`,
                    cells: [
                        <span key="n" className="flex items-center gap-2"><Person person={person} /><RoleBadge role={person.role} />{isHr(viewer) && !person.userId && person.status === "active" && <Badge type="pill-color" size="sm" color="warning">Not invited</Badge>}</span>,
                        person.jobTitle, department ?? "None", person.email,
                    ],
                }))} />
        </>
    );
}
