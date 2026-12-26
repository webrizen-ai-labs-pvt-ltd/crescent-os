import type { ReactNode } from "react";
import { Sidebar } from "@/components/app/sidebar";
import { SourceLink } from "@/components/app/source-link";
import { isAdmin, isHr, isManager } from "@/lib/permissions";
import { waitingFor } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
    const viewer = await requireViewer();
    const [{ name }, waiting] = await Promise.all([getCompany(), isManager(viewer) ? waitingFor(viewer) : []]);
    return (
        <div className="min-h-dvh bg-secondary_subtle lg:pl-66">
            <Sidebar companyName={name} name={`${viewer.firstName} ${viewer.lastName}`} email={viewer.email}
                initials={`${viewer.firstName[0]}${viewer.lastName[0]}`.toUpperCase()} waiting={waiting.length} hr={isHr(viewer)} admin={isAdmin(viewer)} />
            <main className="mx-auto flex max-w-280 flex-col gap-8 px-4 py-8 sm:px-8">{children}<SourceLink /></main>
        </div>
    );
}
