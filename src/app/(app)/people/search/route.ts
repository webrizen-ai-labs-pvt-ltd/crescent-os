import { activePeople } from "@/lib/queries";
import { requireViewer } from "@/lib/session";

export type FoundPerson = { id: string; firstName: string; lastName: string; jobTitle: string };

/** Only what the directory already shows to everyone. */
export async function GET() {
    await requireViewer();
    const people: FoundPerson[] = (await activePeople()).map(({ id, firstName, lastName, jobTitle }) => ({ id, firstName, lastName, jobTitle }));
    return Response.json(people, { headers: { "Cache-Control": "private, no-store" } });
}
