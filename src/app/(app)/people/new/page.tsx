import type { Metadata } from "next";
import { addPerson } from "@/actions/people";
import { HireChat } from "@/components/app/hire-chat";
import { PageHeader } from "@/components/app/page";
import { Button } from "@/components/base/buttons/button";
import { todayIn } from "@/lib/dates";
import { isAdmin, isHr } from "@/lib/permissions";
import { jobQuestions } from "@/lib/questions";
import { activePeople, allDepartments } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Add a person" };

export default async function NewPersonPage() {
    const viewer = await requireViewer(isHr);
    const [people, departments, { name, timezone }] = await Promise.all([activePeople(), allDepartments(), getCompany()]);
    return (
        <>
            <PageHeader title="Add a person"><Button href="/people" size="sm" color="secondary">Back to people</Button></PageHeader>
            <HireChat action={addPerson} companyName={name} questions={jobQuestions({ people, departments, canSetRole: isAdmin(viewer), today: todayIn(timezone) })} />
        </>
    );
}
