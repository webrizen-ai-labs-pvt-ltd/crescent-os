import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { databaseUrl } from "./url";

const store = globalThis as unknown as { crescentSql?: ReturnType<typeof postgres> };

// Many short-lived copies of the app run on Vercel, usually behind a connection pool that can't keep prepared statements.
const hosting = process.env.VERCEL ? { max: 5, idle_timeout: 20, prepare: false } : { max: 10 };

// Connections open on first query, so importing this during `next build` is safe.
const client = (store.crescentSql ??= postgres(databaseUrl() ?? "postgres://unset", { ...hosting, onnotice: () => {} }));

export const db: PostgresJsDatabase<typeof schema> = drizzle(client, { schema });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
