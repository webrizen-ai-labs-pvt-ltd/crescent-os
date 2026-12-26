import "server-only";
import { cache } from "react";
import { eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/db";
import { company, employees } from "@/db/schema";
import { auth } from "./auth";
import type { Viewer } from "./permissions";

export const findCompany = cache(async () => {
    await connection(); // never run during `next build`, where there is no database
    return (await db.select().from(company))[0];
});

export const getCompany = cache(async () => (await findCompany()) ?? redirect("/setup"));

export const getViewer = cache(async (): Promise<Viewer | null> => {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return null;
    const [me] = await db.select().from(employees).where(eq(employees.userId, session.user.id));
    if (!me || me.status !== "active") return null;
    const rows = await db.execute<{ id: string }>(sql`
        with recursive below as (
            select id from employees where manager_id = ${me.id}
            union
            select e.id from employees e join below b on e.manager_id = b.id
        ) select id from below where id <> ${me.id}`);
    return { ...me, reports: new Set(rows.map((row) => row.id)) };
});

/** Every signed-in page and every action starts with this. */
export async function requireViewer(allowed: (viewer: Viewer) => boolean = () => true) {
    await getCompany();
    const viewer = (await getViewer()) ?? redirect("/login");
    if (!allowed(viewer)) notFound();
    return viewer;
}
