import type { Metadata } from "next";
import { AddPasskeyButton } from "@/components/app/passkeys";
import { Button } from "@/components/base/buttons/button";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Welcome" };

export default async function WelcomePage() {
    const viewer = await requireViewer();
    return (
        <div className="flex flex-col gap-6">
            <div>
                <h1 className="text-display-xs font-semibold text-primary">You're in, {viewer.firstName}</h1>
                <p className="mt-2 text-md text-tertiary">Add a passkey and next time you'll sign in with your fingerprint, face or screen lock. There's no password to remember.</p>
            </div>
            <AddPasskeyButton next="/" size="lg" />
            <Button href="/" size="lg" color="tertiary">Not now</Button>
        </div>
    );
}
