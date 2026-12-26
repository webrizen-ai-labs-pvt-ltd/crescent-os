import { File06 } from "@untitledui/icons/File06";
import { addDocument, removeDocument } from "@/actions/documents";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import type { Employee } from "@/db/schema";
import type { Filed } from "@/lib/documents";
import { formatDate, todayIn } from "@/lib/dates";
import { formatSize } from "@/lib/files";
import { canRemoveDocument, type Viewer } from "@/lib/permissions";
import { FormModal } from "./action-form";
import { FileField } from "./file-field";

/** Leave `person` out for company documents. */
export const AddDocument = ({ viewer, person }: { viewer: Viewer; person?: Employee }) => (
    <FormModal trigger="Add document" color="secondary" title="Add a document" action={addDocument} submit="Add document"
        description={!person ? "Everyone at the company can open it." : person.id === viewer.id ? "Only you and HR can see it." : undefined}>
        {person && <input type="hidden" name="employeeId" value={person.id} />}
        <FileField />
        <Input label="Name" name="name" maxLength={120} hint="Leave empty to use the file's name." />
        {person && person.id !== viewer.id && <Checkbox name="hrOnly" value="on" label="Only HR can see this" hint={`Otherwise ${person.firstName} can open it and gets an email.`} />}
    </FormModal>
);

export function DocumentList({ viewer, documents, person, timezone, empty }: { viewer: Viewer; documents: Filed[]; person?: Employee; timezone: string; empty: string }) {
    if (!documents.length) return <p className="text-sm text-tertiary">{empty}</p>;
    return (
        <ul className="divide-y divide-secondary">
            {documents.map((document) => (
                <li key={document.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 flex-1 basis-52 items-center gap-3.5">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl pill-glass"><File06 aria-hidden className="size-5 text-fg-secondary" /></span>
                        <div className="min-w-0 text-sm">
                            <p className="flex flex-wrap items-center gap-2 font-medium break-words text-primary">{document.name}{document.hrOnly && <Badge type="pill-color" size="sm" color="gray">Only HR</Badge>}</p>
                            <p className="text-tertiary">{formatDate(todayIn(timezone, document.createdAt))}, {formatSize(document.size)}{document.by && `, added by ${document.by}`}</p>
                        </div>
                    </div>
                    <div className="flex gap-1">
                        {/* `download` keeps the click a plain download instead of a page change. */}
                        <Button href={`/documents/${document.id}`} download={document.fileName} size="sm" color="tertiary" aria-label={`Download ${document.name}`}>Download</Button>
                        {canRemoveDocument(viewer, document, person ?? null) && (
                            <FormModal trigger="Delete" color="tertiary-destructive" danger title={`Delete ${document.name}?`} description="The file is removed for good." action={removeDocument} submit="Delete document">
                                <input type="hidden" name="id" value={document.id} />
                            </FormModal>
                        )}
                    </div>
                </li>
            ))}
        </ul>
    );
}
