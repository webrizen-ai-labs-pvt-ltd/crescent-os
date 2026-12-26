import type { Metadata } from "next";
import { openSignInLink } from "@/actions/access";
import { ActionForm, SubmitButton } from "@/components/app/action-form";
import { Button } from "@/components/base/buttons/button";

export const metadata: Metadata = { title: "Sign in" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
    const { token } = await searchParams;
    return (
        <ActionForm action={openSignInLink} className="flex flex-col gap-6">
            <h1 className="text-display-xs font-semibold text-primary">Finish signing in</h1>
            <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
            <SubmitButton size="lg">Sign in</SubmitButton>
            <Button href="/login" size="md" color="link-gray">Ask for a new link</Button>
        </ActionForm>
    );
}
