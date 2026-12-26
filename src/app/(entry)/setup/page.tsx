import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { setUpCompany } from "@/actions/access";
import { ActionForm, SubmitButton } from "@/components/app/action-form";
import { TimezoneSelect } from "@/components/app/timezone-select";
import { Input } from "@/components/base/input/input";
import { findCompany } from "@/lib/session";

export const metadata: Metadata = { title: "Set up" };

export default async function SetupPage() {
    if (await findCompany()) redirect("/login");
    return (
        <ActionForm action={setUpCompany} className="flex flex-col gap-5">
            <div>
                <h1 className="text-display-xs font-semibold text-primary">Set up your company</h1>
                <p className="mt-2 text-md text-tertiary">You'll be the first admin. You can invite everyone else next.</p>
            </div>
            <Input label="Setup token" name="token" type="password" isRequired autoComplete="off" hint="The SETUP_TOKEN value from your server settings." />
            <Input label="Company name" name="companyName" isRequired autoComplete="organization" />
            <TimezoneSelect />
            <div className="grid gap-5 sm:grid-cols-2">
                <Input label="First name" name="firstName" isRequired autoComplete="given-name" />
                <Input label="Last name" name="lastName" isRequired autoComplete="family-name" />
            </div>
            <Input label="Job title" name="jobTitle" isRequired autoComplete="organization-title" />
            <Input label="Work email" name="email" type="email" isRequired autoComplete="email" />
            <SubmitButton size="lg">Create company</SubmitButton>
        </ActionForm>
    );
}
