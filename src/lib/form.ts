import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

export type FormState = { ok?: string; error?: string };

/** An expected problem whose message is shown to the person. */
export class UserError extends Error {}

/** Runs an action body, turning expected problems into form messages. */
export async function handle(run: () => Promise<string>): Promise<FormState> {
    try {
        return { ok: await run() };
    } catch (error) {
        unstable_rethrow(error);
        if (error instanceof UserError) return { error: error.message };
        if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? "Check the form and try again." };
        console.error(error);
        return { error: "Something went wrong and nothing was saved. Try again, or check the server log." };
    }
}

export const pgCode = (error: unknown): string | undefined => {
    const e = error as { code?: string; cause?: { code?: string } };
    return e?.cause?.code ?? e?.code;
};

export const read = <T extends z.ZodType>(schema: T, form: FormData): z.output<T> => schema.parse(Object.fromEntries(form));

export const required = (label: string, max = 120) => z.string({ error: `Enter ${label}.` }).trim().min(1, `Enter ${label}.`).max(max, `Keep ${label} under ${max} characters.`);
export const optional = (max = 500) => z.string().trim().max(max, `Keep this under ${max} characters.`).optional().transform((value) => value || null);
export const emailField = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address."));
