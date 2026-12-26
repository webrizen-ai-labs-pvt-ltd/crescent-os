"use client";

import { type FormEvent, useEffect, useState } from "react";
import { Fingerprint04, Mail01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { authClient } from "@/lib/auth-client";

const goHome = () => window.location.assign("/");

export function SignInForm() {
    const [email, setEmail] = useState("");
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState<"email" | "passkey">();
    const [error, setError] = useState<string>();

    // Lets the browser offer saved passkeys right inside the email field.
    useEffect(() => {
        let gone = false;
        void (async () => {
            if (!(await window.PublicKeyCredential?.isConditionalMediationAvailable?.()) || gone) return;
            const result = await authClient.signIn.passkey({ autoFill: true });
            if (!gone && result?.data) goHome();
        })().catch(() => {});
        return () => { gone = true; };
    }, []);

    async function sendLink(event: FormEvent) {
        event.preventDefault();
        setBusy("email");
        setError(undefined);
        const result = await authClient.signIn.magicLink({ email });
        setBusy(undefined);
        if (result.error) setError(result.error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Couldn't send the link. Check the address and try again.");
        else setSent(true);
    }

    async function withPasskey() {
        setBusy("passkey");
        setError(undefined);
        const result = await authClient.signIn.passkey();
        if (result?.data) return goHome();
        setBusy(undefined);
        setError("That passkey didn't work. Try again, or use an email link.");
    }

    if (sent) {
        return (
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-display-md font-semibold text-primary">Check your email</h1>
                    <p className="mt-2 text-md text-tertiary">If <strong className="font-medium text-secondary">{email}</strong> has an account, a sign-in link is on its way. It works for 15 minutes.</p>
                </div>
                <Button size="lg" color="secondary" onPress={() => setSent(false)}>Use another address</Button>
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-6">
            <h1 className="text-display-md font-semibold text-primary">Sign in</h1>
            <form onSubmit={sendLink} className="flex flex-col gap-4">
                <Input label="Work email" name="email" type="email" isRequired hideRequiredIndicator autoComplete="username webauthn" value={email} onChange={setEmail} icon={Mail01} />
                <Button type="submit" size="lg" isLoading={busy === "email"} showTextWhileLoading>Email me a sign-in link</Button>
            </form>
            <Button size="lg" color="secondary" iconLeading={Fingerprint04} isLoading={busy === "passkey"} showTextWhileLoading onPress={withPasskey}>Use a passkey</Button>
            {error && <p role="alert" className="text-sm font-medium text-error-primary">{error}</p>}
        </div>
    );
}
