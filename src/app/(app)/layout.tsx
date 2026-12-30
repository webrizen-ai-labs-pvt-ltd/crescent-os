import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { Shell } from "@/components/app/sidebar";
import { SourceLink } from "@/components/app/source-link";
import { todayIn } from "@/lib/dates";
import { tasksFor } from "@/lib/onboarding";
import { hasTeamWork, isAdmin, isHr, isManager } from "@/lib/permissions";
import { waitingFor } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";
import { workWaiting } from "@/lib/work";
import { workday } from "@/lib/workday";

export default async function AppLayout({ children }: { children: ReactNode }) {
    const viewer = await requireViewer();
    const manager = isManager(viewer);
    const company = await getCompany();
    const { name, timezone, hoursPerDay } = company;
    const [day, waiting, steps, work, jar] = await Promise.all([workday(viewer.id, timezone, hoursPerDay), manager ? waitingFor(viewer) : [], manager ? tasksFor(viewer) : [], workWaiting(viewer, todayIn(timezone)), cookies()]);
    return (
        <Shell companyName={name} person={{ firstName: viewer.firstName, lastName: viewer.lastName, email: viewer.email }} waiting={waiting.length} steps={steps.length} work={work} teamWork={hasTeamWork(viewer, company)}
            manager={manager} hr={isHr(viewer)} admin={isAdmin(viewer)} day={day} startSmall={jar.get("menu")?.value === "small"}>
            <div className="settle flex flex-col gap-7">{children}<SourceLink /></div>
        </Shell>
    );
}
