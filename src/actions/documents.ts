"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { documents, employees } from "@/db/schema";
import { audit, fullName } from "@/lib/audit";
import { appUrl } from "@/lib/auth";
import { readUpload, saveDocument } from "@/lib/documents";
import { type FormState, handle, optional, UserError } from "@/lib/form";
import { sendMailQuietly } from "@/lib/mail";
import { canAddDocument, canRemoveDocument, isHr } from "@/lib/permissions";
import { requireViewer } from "@/lib/session";

/** Without an `employeeId` the document is for the whole company. */
export async function addDocument(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        const id = form.get("employeeId");
        const name = optional(120).parse(form.get("name") ?? undefined);
        const [person] = id ? await db.select().from(employees).where(eq(employees.id, z.uuid().parse(id))) : [];
        if (id ? !person || !canAddDocument(viewer, person) : !isHr(viewer)) throw new UserError("You can't add documents here.");
        // Nobody can hide a document about themselves from themselves.
        const hrOnly = Boolean(person) && person.id !== viewer.id && form.get("hrOnly") === "on";
        const file = await readUpload(viewer, form.get("file"));
        await db.transaction(async (tx) => {
            const document = await saveDocument(tx, file, { employeeId: person?.id ?? null, name, hrOnly, uploadedBy: viewer.id });
            // Names of personal documents can be sensitive, so they stay out of the log.
            await audit(tx, viewer, person ? `Added a document for ${fullName(person)}` : `Added company document ${document.name}`, person ? { hrOnly } : undefined);
        });
        if (person && person.id !== viewer.id && !hrOnly && person.userId && person.status === "active") {
            after(() => sendMailQuietly({
                to: person.email,
                subject: "You have a new document",
                lines: [`${fullName(viewer)} added a document to your file.`],
                action: { label: "Open your documents", url: `${appUrl.origin}/documents` },
            }));
        }
        revalidatePath("/", "layout");
        return "Document added";
    });
}

export async function removeDocument(_: FormState, form: FormData): Promise<FormState> {
    return handle(async () => {
        const viewer = await requireViewer();
        await db.transaction(async (tx) => {
            const [row] = await tx.select({ document: documents, person: employees }).from(documents)
                .leftJoin(employees, eq(employees.id, documents.employeeId)).where(eq(documents.id, z.uuid().parse(form.get("id"))));
            if (!row || !canRemoveDocument(viewer, row.document, row.person)) throw new UserError("You can't delete this document.");
            await tx.delete(documents).where(eq(documents.id, row.document.id));
            await audit(tx, viewer, row.person ? `Deleted a document from ${fullName(row.person)}'s file` : `Deleted company document ${row.document.name}`);
        });
        revalidatePath("/", "layout");
        return "Document deleted";
    });
}
