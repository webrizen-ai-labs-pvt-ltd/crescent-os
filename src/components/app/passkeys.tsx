"use client";

import { useState } from "react";
import { Fingerprint04, Key01 } from "@untitledui/icons";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { authClient } from "@/lib/auth-client";
import { useToast } from "./toast";

export function AddPasskeyButton({ next, size = "sm" }: { next?: string; size?: "sm" | "lg" }) {
    const router = useRouter();
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string>();
    async function add() {
        setBusy(true);
        setError(undefined);
        const result = await authClient.passkey.addPasskey();
        setBusy(false);
        const problem = result?.error as { code?: string; status?: number } | null | undefined;
        if (problem) {
            if (problem.code === "SESSION_NOT_FRESH") setError("You signed in a while ago. Sign out and in again, then add the passkey.");
            else if (problem.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") setError("This device already has a passkey for you.");
            else setError("No passkey was added. Try again when you're ready.");
            return;
        }
        toast("Passkey added");
        if (next) router.push(next);
        else router.refresh();
    }
    return (
        <div className="flex flex-col gap-2">
            <Button size={size} iconLeading={Fingerprint04} isLoading={busy} showTextWhileLoading onPress={add}>Add a passkey</Button>
            {error && <p role="alert" className="text-sm font-medium text-error-primary">{error}</p>}
        </div>
    );
}

export function PasskeyList({ passkeys }: { passkeys: { id: string; label: string; added: string }[] }) {
    const router = useRouter();
    const toast = useToast();
    const [error, setError] = useState<string>();
    async function remove(id: string) {
        const result = await authClient.passkey.deletePasskey({ id });
        if (result.error) return setError("Couldn't remove that passkey. Sign out and in again, then retry.");
        toast("Passkey removed");
        router.refresh();
    }
    if (!passkeys.length) return <p className="text-sm text-tertiary">You sign in with an email link. Add a passkey to use your fingerprint, face or screen lock instead.</p>;
    return (
        <>
            <ul className="divide-y divide-secondary">
                {passkeys.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                        <Key01 className="size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-primary">{item.label}</p>
                            <p className="text-sm text-tertiary">Added {item.added}</p>
                        </div>
                        <Button size="sm" color="tertiary-destructive" onPress={() => remove(item.id)}>Remove</Button>
                    </li>
                ))}
            </ul>
            {error && <p role="alert" className="mt-3 text-sm font-medium text-error-primary">{error}</p>}
        </>
    );
}
