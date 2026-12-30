import { fullName } from "@/lib/audit";
import { appUrl } from "@/lib/auth";
import { isId } from "@/lib/form";
import { meetingFor } from "@/lib/meetings";
import { repeatRule } from "@/lib/schedule";
import { getCompany, requireViewer } from "@/lib/session";

const escape = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** Calendar files allow 75 bytes per line. Longer ones continue on a line that starts with a space. */
const fold = (line: string) => {
    const parts = [""];
    for (const letter of line) {
        if (Buffer.byteLength(parts.at(-1)! + letter) > 74) parts.push("");
        parts[parts.length - 1] += letter;
    }
    return parts.join("\r\n ");
};

/** A file for Google Calendar, Outlook or Apple Calendar, which then does the reminding. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
    const viewer = await requireViewer();
    const { id } = await params;
    const found = isId(id) ? await meetingFor(viewer, id) : null;
    if (!found) return new Response("Not found", { status: 404 });
    const { meeting, people } = found;
    const { timezone, workDays } = await getCompany();
    const at = (date: string) => `;TZID=${timezone}:${date.replaceAll("-", "")}T${meeting.time.replace(":", "")}00`;
    const url = `${appUrl.origin}/meetings/${meeting.id}`;
    const organiser = people.find((person) => person.id === meeting.organiserId);
    const rule = repeatRule(meeting, workDays, timezone);
    const lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Crescent OS//Meetings//EN", "BEGIN:VEVENT",
        `UID:${meeting.id}@${appUrl.hostname}`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`,
        `DTSTART${at(meeting.startDate)}`, `DURATION:PT${meeting.minutes}M`, ...(rule ? [`RRULE:${rule}`] : []),
        ...meeting.skipped.map((date) => `EXDATE${at(date)}`),
        `SUMMARY:${escape(meeting.title)}`, `DESCRIPTION:${escape(`${organiser ? `Organised by ${fullName(organiser)}\n` : ""}Agenda and notes: ${url}`)}`,
        ...(meeting.link ? [`LOCATION:${escape(meeting.link)}`] : []), `URL:${url}`,
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(meeting.title)}`, "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT", "END:VCALENDAR", "",
    ];
    return new Response(lines.map(fold).join("\r\n"), {
        headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="meeting.ics"', "cache-control": "private, no-store" },
    });
}
