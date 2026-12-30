import { sql } from "drizzle-orm";
import { db } from "@/db";
import { settingsProblems } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
    if (settingsProblems().length) return Response.json({ status: "settings missing" }, { status: 503 });
    try {
        await db.execute(sql`select 1`);
        return Response.json({ status: "ok" });
    } catch {
        return Response.json({ status: "database unavailable" }, { status: 503 });
    }
}
