"use client";

import { useId, useState } from "react";
import { Label } from "@/components/base/input/label";
import { FILE_ACCEPT, FILE_HINT, MAX_FILE_BYTES } from "@/lib/files";

/** Checks the size before sending, because the server cuts off requests that are too big. */
export function FileField({ label = "File" }: { label?: string }) {
    const id = useId();
    const [tooBig, setTooBig] = useState(false);
    return (
        <div>
            <Label htmlFor={id} isRequired className="mb-1.5">{label}</Label>
            <input
                id={id} type="file" name="file" required accept={FILE_ACCEPT} aria-describedby={`${id}-hint`} aria-invalid={tooBig}
                onChange={(event) => {
                    const big = (event.target.files?.[0]?.size ?? 0) > MAX_FILE_BYTES;
                    setTooBig(big);
                    event.target.setCustomValidity(big ? "This file is over 4 MB. Choose a smaller one." : "");
                }}
                className="w-full cursor-pointer rounded-lg bg-primary text-sm text-tertiary shadow-xs ring-1 ring-primary outline-hidden ring-inset file:mr-3 file:cursor-pointer file:border-0 file:border-r file:border-solid file:border-secondary file:bg-secondary file:px-3.5 file:py-2.5 file:text-sm file:font-semibold file:text-secondary focus-visible:ring-2 focus-visible:ring-brand aria-invalid:ring-error"
            />
            <p id={`${id}-hint`} className={`mt-1.5 text-sm ${tooBig ? "text-error-primary" : "text-tertiary"}`}>{tooBig ? "This file is over 4 MB. Choose a smaller one." : FILE_HINT}</p>
        </div>
    );
}
