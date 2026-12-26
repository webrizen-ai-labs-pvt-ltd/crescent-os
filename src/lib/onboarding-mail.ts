import "server-only";
import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { type Employee, employees } from "@/db/schema";
import { fullName } from "./audit";
import { appUrl } from "./auth";
import { formatDate } from "./dates";
import { sendMailQuietly } from "./mail";
import type { Viewer } from "./permissions";

/** Sent after the response, and only if the manager has something to do. */
export function tellManager(viewer: Viewer, person: Employee, steps: number) {
    const { managerId } = person;
    if (!steps || !managerId || managerId === viewer.id) return;
    after(async () => {
        const [manager] = await db.select().from(employees).where(and(eq(employees.id, managerId), eq(employees.status, "active")));
        if (manager) await sendMailQuietly({
            to: manager.email,
            subject: `Get ready for ${fullName(person)}`,
            lines: [`${fullName(person)} joins your team as ${person.jobTitle}. Start date: ${formatDate(person.startDate)}.`, `You have ${steps} onboarding ${steps === 1 ? "step" : "steps"} to do.`],
            action: { label: "See the steps", url: `${appUrl.origin}/people/${person.id}` },
        });
    });
}
