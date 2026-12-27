import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentFiles, documents, employees } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { downloadHeader } from "@/lib/files";
import { isId } from "@/lib/form";
import { canSeeDocument } from "@/lib/permissions";
import { requireViewer } from "@/lib/session";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
    const viewer = await requireViewer();
    const { id } = await params;
    const missing = () => new Response("This document isn't available.", { status: 404 });
    if (!isId(id)) return missing();
    const [row] = await db.select({ document: documents, person: employees }).from(documents)
        .leftJoin(employees, eq(employees.id, documents.employeeId)).where(eq(documents.id, id));
    if (!row || !canSeeDocument(viewer, row.document)) return missing();
    const { document, person } = row;
    const [file] = await db.select().from(documentFiles).where(eq(documentFiles.documentId, id));
    if (!file) return missing();
    // Opening someone else's personal document leaves a trace.
    if (person && person.id !== viewer.id) await db.transaction((tx) => audit(tx, viewer, `Opened a document in ${fullName(person)}'s file`));
    return new Response(new Uint8Array(file.data), {
        headers: { "Content-Type": document.mimeType, "Content-Disposition": downloadHeader(document.fileName), "Cache-Control": "private, no-store" },
    });
}
