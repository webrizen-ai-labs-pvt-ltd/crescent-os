import type { Metadata } from "next";
import { desc, lt } from "drizzle-orm";
import { DataTable } from "@/components/app/data-table";
import { PageHeader } from "@/components/app/page";
import { Button } from "@/components/base/buttons/button";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { formatStamp } from "@/lib/dates";
import { isAdmin } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Audit log" };

const PAGE = 50;
const show = (value: unknown): string =>
    value === null || value === "" ? "none" : Array.isArray(value) ? value.join(", ") : typeof value === "object" ? Object.entries(value).map(([k, v]) => `${k} ${show(v)}`).join(", ") : String(value);

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ before?: string | string[] }> }) {
    await requireViewer(isAdmin);
    const { timezone } = await getCompany();
    const { before } = await searchParams;
    const cursor = typeof before === "string" && /^\d{1,15}$/.test(before) ? Number(before) : null;
    const rows = await db.select().from(auditLog).where(cursor ? lt(auditLog.id, cursor) : undefined).orderBy(desc(auditLog.id)).limit(PAGE + 1);
    const page = rows.slice(0, PAGE);
    return (
        <>
            <PageHeader title="Audit log" description="Who changed what, newest first." />
            <DataTable title="Changes" columns={["Change", "By", "When", "Details"]} empty="Nothing here yet."
                rows={page.map((entry) => ({
                    id: String(entry.id),
                    cells: [
                        <span key="c" className="font-medium text-primary">{entry.summary}</span>, entry.actorName, <span key="w" className="whitespace-nowrap">{formatStamp(entry.at, timezone)}</span>,
                        <span key="d" className="break-words">{entry.details ? Object.entries(entry.details).map(([key, value]) => `${key}: ${show(value)}`).join("; ") : ""}</span>,
                    ],
                }))} />
            {rows.length > PAGE && <Button href={`/audit?before=${page.at(-1)!.id}`} size="sm" color="secondary" className="self-start">Show older</Button>}
        </>
    );
}
