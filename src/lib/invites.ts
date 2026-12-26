import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, type Employee, invites, user } from "@/db/schema";
import { fullName } from "./audit";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const INVITE_DAYS = 7;

/** Creates the sign-in account if needed and replaces any earlier invite. Returns the raw token. */
export async function createInvite(tx: Tx, person: Employee) {
    if (!person.userId) {
        const id = randomUUID();
        await tx.insert(user).values({ id, name: fullName(person), email: person.email });
        await tx.update(employees).set({ userId: id }).where(eq(employees.id, person.id));
    }
    const token = randomBytes(32).toString("base64url");
    const values = { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) };
    await tx.insert(invites).values({ employeeId: person.id, ...values }).onConflictDoUpdate({ target: invites.employeeId, set: values });
    return token;
}
