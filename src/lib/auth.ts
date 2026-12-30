import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { findAppUrl, findIpHeader } from "./env";
import { sendMailQuietly } from "./mail";
import { authSecret } from "./secret";
import { allow } from "./throttle";

const building = process.env.NEXT_PHASE === "phase-production-build";
export const appUrl = findAppUrl();
const ipHeader = findIpHeader();

const activeEmployee = async (userId: string) =>
    (await db.select({ id: schema.employees.id }).from(schema.employees)
        .where(and(eq(schema.employees.userId, userId), eq(schema.employees.status, "active")))).length > 0;

/** While set, a new sign-in token is handed to the server instead of being emailed. */
const capture = new AsyncLocalStorage<{ token?: string }>();

export const auth = betterAuth({
    appName: "Crescent OS",
    baseURL: appUrl.origin,
    secret: building ? "only-used-while-building-never-at-runtime" : authSecret(),
    database: drizzleAdapter(db, { provider: "pg", schema }),
    // Names come from the employee record, so nobody can rename their sign-in account.
    disabledPaths: ["/update-user"],
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: process.env.NODE_ENV === "production", storage: "database", window: 60, max: 300,
        // Colleagues often share one office address, so these leave room for everyone arriving at once.
        customRules: { "/sign-in/*": { window: 10, max: 30 } } },
    advanced: {
        useSecureCookies: appUrl.protocol === "https:",
        ipAddress: { ipAddressHeaders: ipHeader ? [ipHeader] : [] },
    },
    databaseHooks: {
        session: {
            create: {
                // Every sign-in method ends here, so people who left can never get a session.
                before: async (session) => (await activeEmployee(session.userId)) ? undefined : false,
            },
        },
    },
    plugins: [
        passkey({
            rpID: appUrl.hostname,
            rpName: "Crescent OS",
            origin: appUrl.origin,
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
        }),
        magicLink({
            expiresIn: 60 * 15,
            disableSignUp: true,
            storeToken: "hashed",
            rateLimit: { window: 60, max: 60 },
            sendMagicLink: async ({ email, token }) => {
                const captured = capture.getStore();
                if (captured) {
                    captured.token = token;
                    return;
                }
                const address = email.toLowerCase();
                if (!(await allow("link", address, 5, 15 * 60_000))) return;
                const [person] = await db.select({ userId: schema.employees.userId }).from(schema.employees)
                    .where(and(eq(schema.employees.email, address), eq(schema.employees.status, "active")));
                if (!person?.userId) return;
                // Sent after responding, so the reply takes equally long whether or not the address exists.
                after(() => sendMailQuietly({
                    to: address,
                    subject: "Sign in to Crescent OS",
                    lines: ["Use the button below to sign in."],
                    action: { label: "Sign in", url: `${appUrl.origin}/verify?token=${encodeURIComponent(token)}` },
                    footnote: "This link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.",
                }));
            },
        }),
        nextCookies(), // must stay last
    ],
});

/** Signs the browser in as this address. Only call after proving who they are. */
export async function signInDirectly(email: string) {
    const requestHeaders = await headers();
    const captured: { token?: string } = {};
    await capture.run(captured, () => auth.api.signInMagicLink({ body: { email }, headers: requestHeaders }));
    if (!captured.token) throw new Error("No sign-in token was created");
    await auth.api.magicLinkVerify({ query: { token: captured.token }, headers: requestHeaders });
}
