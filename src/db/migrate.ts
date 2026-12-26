import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Applies pending migrations. The lock stops two starting servers from racing, but only works on a direct connection. */
export async function runMigrations(url: string, { lock = true } = {}) {
    const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
    try {
        if (lock) await client`select pg_advisory_lock(727274)`;
        await migrate(drizzle(client), { migrationsFolder: join(process.cwd(), "drizzle") });
    } finally {
        await client.end();
    }
}
