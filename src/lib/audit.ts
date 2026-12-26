import "server-only";
import type { Tx } from "@/db";
import { auditLog, type Employee } from "@/db/schema";

export const fullName = (person: Pick<Employee, "firstName" | "lastName">) => `${person.firstName} ${person.lastName}`;

/** Takes the transaction, so a change and its log entry are saved together or not at all. */
export const audit = (tx: Tx, actor: Pick<Employee, "id" | "firstName" | "lastName">, summary: string, details?: Record<string, unknown>) =>
    tx.insert(auditLog).values({ actorId: actor.id, actorName: fullName(actor), summary, details });
