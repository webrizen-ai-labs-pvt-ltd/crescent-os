import type { Metadata } from "next";
import { getAuthenticatorName } from "@better-auth/passkey";
import { desc, eq } from "drizzle-orm";
import { updateDetails } from "@/actions/people";
import { ChatModal } from "@/components/app/chat-form";
import { Facts, PageHeader, Section } from "@/components/app/page";
import { AddPasskeyButton, PasskeyList } from "@/components/app/passkeys";
import { db } from "@/db";
import { passkey } from "@/db/schema";
import { formatStamp } from "@/lib/dates";
import { detailAnswers, detailQuestions } from "@/lib/questions";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
    const viewer = await requireViewer();
    const { timezone } = await getCompany();
    const keys = await db.select().from(passkey).where(eq(passkey.userId, viewer.userId!)).orderBy(desc(passkey.createdAt));
    return (
        <>
            <PageHeader title="Your account" description={viewer.email} />
            <div className="grid items-start gap-7 lg:grid-cols-2">
                <Section title="Passkeys" description="Sign in with your fingerprint, face or screen lock." action={<AddPasskeyButton />}>
                    <PasskeyList passkeys={keys.map((key) => ({
                        id: key.id, label: key.name || (key.aaguid && getAuthenticatorName(key.aaguid)) || "Passkey", added: key.createdAt ? formatStamp(key.createdAt, timezone) : "earlier",
                    }))} />
                </Section>
                <Section title="Personal details" description="Only you and HR can see these, except your phone."
                    action={<ChatModal trigger="Edit" color="secondary" title="Edit personal details" action={updateDetails} submit="Save changes" fixed={{ id: viewer.id }} known={detailAnswers(viewer)} intro="Here's what I have. Tap anything to change it." questions={detailQuestions} />}>
                    <Facts items={[["Phone", viewer.phone], ["Personal email", viewer.personalEmail], ["Home address", viewer.address], ["Emergency contact", viewer.emergencyName], ["Emergency phone", viewer.emergencyPhone]]} />
                </Section>
            </div>
        </>
    );
}
