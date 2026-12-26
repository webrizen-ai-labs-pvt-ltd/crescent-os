import type { Metadata } from "next";
import { addPerson } from "@/actions/people";
import { ActionForm, SubmitButton } from "@/components/app/action-form";
import { PageHeader } from "@/components/app/page";
import { JobFields } from "@/components/app/person-fields";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { todayIn } from "@/lib/dates";
import { isAdmin, isHr } from "@/lib/permissions";
import { activePeople, allDepartments } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Add a person" };

export default async function NewPersonPage() {
    const viewer = await requireViewer(isHr);
    const [people, departments, { timezone }] = await Promise.all([activePeople(), allDepartments(), getCompany()]);
    return (
        <>
            <PageHeader title="Add a person" />
            <ActionForm action={addPerson} className="flex max-w-180 flex-col gap-6 rounded-xl bg-primary p-6 shadow-xs ring-1 ring-secondary">
                <JobFields people={people} departments={departments} canSetRole={isAdmin(viewer)} today={todayIn(timezone)} />
                <Checkbox name="invite" value="on" defaultSelected label="Email an invite now" hint="You can also invite them later from their page." />
                <div className="flex gap-3">
                    <SubmitButton size="md">Add person</SubmitButton>
                    <Button href="/people" size="md" color="secondary">Go back</Button>
                </div>
            </ActionForm>
        </>
    );
}
