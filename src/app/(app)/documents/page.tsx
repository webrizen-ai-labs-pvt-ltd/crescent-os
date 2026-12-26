import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Light } from "@/brand/light";
import { AddDocument, DocumentList } from "@/components/app/documents";
import { Face } from "@/components/app/face";
import { Folder, FolderShapes } from "@/components/app/folder";
import { PageHeader, Section } from "@/components/app/page";
import { fullName } from "@/lib/audit";
import { companyDocuments, documentsOf, teamFolders } from "@/lib/documents";
import { canAddDocument, isHr } from "@/lib/permissions";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Documents" };

const files = (count: number) => (count ? `${count} ${count === 1 ? "file" : "files"}` : "Empty");
const arts: Light[] = ["iris", "sand", "ember", "silver", "dusk", "tide"];

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ folder?: string | string[] }> }) {
    const viewer = await requireViewer();
    const { folder } = await searchParams;
    const open = typeof folder === "string" ? folder : "company";
    const hr = isHr(viewer);
    const [{ timezone }, shared, mine, team] = await Promise.all([getCompany(), companyDocuments(), documentsOf(viewer, viewer.id), hr ? teamFolders(viewer) : []]);

    if (open !== "company" && open !== "me") {
        if (!hr) notFound();
        const chosen = team.find(({ person }) => person.id === open)?.person;
        if (open !== "team" && !chosen) notFound();
        return (
            <>
                <FolderShapes />
                <PageHeader title="Team documents" description="Everyone who has files. To start a folder, add a document on someone's page." />
                {team.length > 0
                    ? (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {team.map(({ person, count }, index) => (
                                <Folder key={person.id} art={arts[index % arts.length]} href={`/documents?folder=${person.id}`} title={fullName(person)} detail={files(count)} count={count} current={person.id === open} />
                            ))}
                        </div>
                    )
                    : <p className="pane px-6 py-12 text-center text-md text-tertiary">Nobody on the team has documents yet.</p>}
                {chosen && (
                    <Section title={fullName(chosen)} description="Managers can't see these." action={canAddDocument(viewer, chosen) && <AddDocument viewer={viewer} person={chosen} />}>
                        <DocumentList viewer={viewer} documents={await documentsOf(viewer, chosen.id)} person={chosen} timezone={timezone} empty="No documents yet." />
                    </Section>
                )}
            </>
        );
    }

    const total = team.reduce((sum, { count }) => sum + count, 0);
    return (
        <>
            <FolderShapes />
            <PageHeader title="Documents" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Folder art="tide" href="/documents?folder=company" title="Company" detail={files(shared.length)} count={shared.length} current={open === "company"} />
                <Folder art="dusk" href="/documents?folder=me" title="Yours" detail={files(mine.length)} count={mine.length} current={open === "me"} />
                {hr && (
                    <Folder art="ember" href="/documents?folder=team" title="Team" detail={files(total)} count={total}>
                        <span className="flex -space-x-2.5">{team.slice(0, 3).map(({ person }) => <Face key={person.id} person={person} size="xs" />)}</span>
                    </Folder>
                )}
            </div>
            {open === "company" ? (
                <Section title="Company documents" description="Policies, handbooks and forms for everyone." action={hr && <AddDocument viewer={viewer} />}>
                    <DocumentList viewer={viewer} documents={shared} timezone={timezone} empty={hr ? "Add your handbook or policies so everyone can find them." : "HR hasn't added any yet."} />
                </Section>
            ) : (
                <Section title="Your documents" description="Only you and HR can see these." action={<AddDocument viewer={viewer} person={viewer} />}>
                    <DocumentList viewer={viewer} documents={mine} person={viewer} timezone={timezone} empty="Contracts, IDs and certificates will show up here." />
                </Section>
            )}
        </>
    );
}
