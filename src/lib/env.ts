import { databaseUrl, databaseUrlIsBroken } from "../db/url.ts";

type Env = Record<string, string | undefined>;

const withProtocol = (address: string) => new URL(/^https?:\/\//.test(address) ? address : `https://${address}`);

/** APP_URL wins. On Vercel it can be left out, and previews always use their own address. */
export function findAppUrl(env: Env = process.env) {
    const preview = env.VERCEL_ENV === "preview" ? (env.VERCEL_BRANCH_URL ?? env.VERCEL_URL) : undefined;
    return withProtocol(preview || env.APP_URL || env.VERCEL_PROJECT_PRODUCTION_URL || "http://localhost:3000");
}

/** The header holding the visitor's address. Vercel sets its own and removes any a visitor sends. */
export const findIpHeader = (env: Env = process.env) => env.CLIENT_IP_HEADER || (env.VERCEL ? "x-vercel-forwarded-for" : undefined);

/** Everything still wrong with the settings, in words an owner can act on. */
export function settingsProblems(env: Env = process.env) {
    const problems: string[] = [];
    if (databaseUrlIsBroken(env)) problems.push("DATABASE_URL isn't a valid address. It looks like postgres://user:password@host/name. Special characters in the password must be encoded, such as %40 for @.");
    else if (!databaseUrl(env)) problems.push(env.VERCEL ? "No database. Open your project's Storage tab, connect a Postgres database, then redeploy." : "DATABASE_URL is missing.");
    if (env.AUTH_SECRET && env.AUTH_SECRET.length < 32) problems.push("AUTH_SECRET must be at least 32 characters. You can also remove it, because SETUP_TOKEN is enough for a new installation.");
    if (!env.SETUP_TOKEN) problems.push(`SETUP_TOKEN is missing. It's your setup code: any text of at least 16 characters${env.VERCEL ? ". Add it under Settings, Environment Variables" : ""}.`);
    else if (env.SETUP_TOKEN.length < 16) problems.push("SETUP_TOKEN must be at least 16 characters.");
    if (!env.APP_URL && !env.VERCEL) problems.push("APP_URL is missing.");
    if (env.SMTP_HOST && env.SMTP_HOST !== "log" && !env.MAIL_FROM) problems.push("MAIL_FROM is missing. It's the address emails are sent from.");
    return problems;
}
