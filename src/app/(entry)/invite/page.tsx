import type { Metadata } from "next";
import { and, eq, gt } from "drizzle-orm";
import { acceptInvite } from "@/actions/access";
import { ActionForm, SubmitButton } from "@/components/app/action-form";
import { Button } from "@/components/base/buttons/button";
import { db } from "@/db";
import { employees, invites } from "@/db/schema";
import { hashToken } from "@/lib/invites";
import { getCompany } from "@/lib/session";

export const metadata: Metadata = { title: "Accept invite" };

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
    const { token } = await searchParams;
    const { name } = await getCompany();
    const [person] = typeof token === "string"
        ? await db.select({ firstName: employees.firstName }).from(invites).innerJoin(employees, eq(employees.id, invites.employeeId))
            .where(and(eq(invites.tokenHash, hashToken(token)), gt(invites.expiresAt, new Date()), eq(employees.status, "active")))
        : [];
    if (!person) {
        return (
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-display-md font-semibold text-primary">This invite no longer works</h1>
                    <p className="mt-2 text-md text-tertiary">It expired or was already used. If you've joined before, sign in with your work email. Otherwise ask HR for a new invite.</p>
                </div>
                <Button href="/login" size="lg">Go to sign in</Button>
            </div>
        );
    }
    return (
        <ActionForm action={acceptInvite} className="flex flex-col gap-6">
            <div>
                <h1 className="text-display-md font-semibold text-primary">Welcome, {person.firstName}</h1>
                <p className="mt-2 text-md text-tertiary">{name} uses Crescent OS for attendance, leave and people records.</p>
            </div>
            <input type="hidden" name="token" value={token} />
            <SubmitButton size="lg">Accept and sign in</SubmitButton>
        </ActionForm>
    );
}
