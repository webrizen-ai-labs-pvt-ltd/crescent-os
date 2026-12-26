type Env = Record<string, string | undefined>;

/** Hosted databases add extras such as "supa" or "pgbouncer" that Postgres itself rejects, so only known options are kept. */
function clean(value: string) {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) if (!["sslmode", "channel_binding"].includes(key)) url.searchParams.delete(key);
    return url.toString();
}

const pick = (env: Env, names: string[]) => {
    const value = names.map((name) => env[name]).find(Boolean);
    return value ? clean(value) : undefined;
};

/** The names cover a database set by hand, and those Neon and Supabase add when connected through Vercel. */
export const databaseUrl = (env: Env = process.env) => pick(env, ["DATABASE_URL", "POSTGRES_URL"]);

/** Migrations need a direct connection, not a shared pool. */
export const directDatabaseUrl = (env: Env = process.env) => pick(env, ["DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING"]);
