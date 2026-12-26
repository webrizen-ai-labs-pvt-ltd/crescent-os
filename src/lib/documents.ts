import "server-only";
import { asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { type Document, documentFiles, documents, employees } from "@/db/schema";
import { detectType, MAX_FILE_BYTES } from "./files";
import { UserError } from "./form";
import { canSeeDocument, type Viewer } from "./permissions";
import { allow } from "./throttle";

export type Upload = { data: Buffer; fileName: string; mimeType: string; size: number };

/** Checks an uploaded file before anything is saved. */
export async function readUpload(viewer: Viewer, value: FormDataEntryValue | null): Promise<Upload> {
    if (!(value instanceof File) || !value.size) throw new UserError("Choose a file.");
    if (value.size > MAX_FILE_BYTES) throw new UserError("This file is over 4 MB. Choose a smaller one.");
    const data = Buffer.from(await value.arrayBuffer());
    const fileName = value.name.replace(/\p{Cc}/gu, "").slice(-200) || "document";
    const mimeType = detectType(data, fileName);
    if (!mimeType) throw new UserError("Use a PDF, Word (.docx), JPG, PNG or WebP file.");
    if (!(await allow("upload", viewer.id, 60, 60 * 60_000))) throw new UserError("That's a lot of files at once. Try again in an hour.");
    return { data, fileName, mimeType, size: data.length };
}

export async function saveDocument(tx: Tx, { data, ...file }: Upload, about: { employeeId: string | null; name?: string | null; hrOnly?: boolean; uploadedBy: string }) {
    const name = about.name || file.fileName.replace(/\.[^.]+$/, "").slice(0, 120) || file.fileName;
    const [document] = await tx.insert(documents).values({ ...file, ...about, name }).returning();
    await tx.insert(documentFiles).values({ documentId: document.id, data });
    return document;
}

/** `by` is who added it, while they are still on record. */
export type Filed = Document & { by: string | null };
const filed = () => db.select({ document: documents, first: employees.firstName, last: employees.lastName }).from(documents).leftJoin(employees, eq(employees.id, documents.uploadedBy)).$dynamic();
const named = (rows: { document: Document; first: string | null; last: string | null }[]): Filed[] => rows.map(({ document, first, last }) => ({ ...document, by: first && `${first} ${last}` }));

export const companyDocuments = async () => named(await filed().where(isNull(documents.employeeId)).orderBy(asc(documents.name)));

export const documentsOf = async (viewer: Viewer, employeeId: string) =>
    named(await filed().where(eq(documents.employeeId, employeeId)).orderBy(desc(documents.createdAt))).filter((document) => canSeeDocument(viewer, document));

/** One folder for each person who has documents. HR only; their own folder is listed separately. */
export const teamFolders = (viewer: Viewer) =>
    db.select({ person: employees, count: sql<number>`count(*)::int` }).from(documents).innerJoin(employees, eq(employees.id, documents.employeeId))
        .where(ne(documents.employeeId, viewer.id)).groupBy(employees.id).orderBy(asc(employees.firstName), asc(employees.lastName));
