import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Allows `max` calls per key in each window. Counted in the database, so the limit
 * holds however many copies of the app are running. Keys are hashed because they can be email addresses.
 */
export async function allow(name: string, key: string, max: number, windowMs: number) {
    const bucket = `app:${name}:${createHash("sha256").update(key).digest("hex")}`;
    const now = Date.now();
    const expired = sql`rate_limit.last_request <= ${now - windowMs}::bigint`;
    const [row] = await db.execute<{ count: number }>(sql`
        insert into rate_limit (id, key, count, last_request) values (${randomUUID()}, ${bucket}, 1, ${now}::bigint)
        on conflict (key) do update set
            count = case when ${expired} then 1 else rate_limit.count + 1 end,
            last_request = case when ${expired} then ${now}::bigint else rate_limit.last_request end
        returning count`);
    // Old counts are useless, and anyone can add new ones, so clear them now and then.
    if (Math.random() < 0.01) await db.execute(sql`delete from rate_limit where last_request < ${now - 86_400_000}::bigint`);
    return row.count <= max;
}
