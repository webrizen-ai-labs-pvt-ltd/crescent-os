import type { Company, Meeting } from "@/db/schema";
import { addDays, formatDate, momentOf, weekday } from "./dates";

export type Schedule = Pick<Meeting, "startDate" | "repeats" | "endDate" | "skipped">;
type Days = Company["workDays"];

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const dayOfMonth = (date: string) => Number(date.slice(8));
/** 1 for the first Friday of a month, 2 for the second. The fifth means the last, because most months have no fifth. */
export const weekOfMonth = (date: string) => Math.ceil(dayOfMonth(date) / 7);
const isLastOfMonth = (date: string) => addDays(date, 7).slice(5, 7) !== date.slice(5, 7);

/** Whether the pattern falls on this day, even if that one is skipped. */
export function fallsOn({ startDate, repeats, endDate }: Schedule, date: string, workDays: Days) {
    if (date < startDate || (endDate && date > endDate)) return false;
    if (date === startDate) return true;
    if (repeats === "once") return false;
    if (repeats === "daily") return workDays.includes(weekday(date));
    if (repeats === "weekly") return daysBetween(startDate, date) % 7 === 0;
    if (repeats === "fortnightly") return daysBetween(startDate, date) % 14 === 0;
    return weekday(date) === weekday(startDate) && (weekOfMonth(startDate) === 5 ? isLastOfMonth(date) : weekOfMonth(date) === weekOfMonth(startDate));
}

const happens = (meeting: Schedule, date: string, workDays: Days) => fallsOn(meeting, date, workDays) && !meeting.skipped.includes(date);

/** Far enough to get past a long run of skipped ones, and short enough to always end. */
const FAR = 400;

/** The first one on or after `from`. */
export function nextOn(meeting: Schedule, from: string, workDays: Days) {
    const start = from > meeting.startDate ? from : meeting.startDate;
    for (let step = 0; step < FAR; step += 1) {
        const date = addDays(start, step);
        if (meeting.endDate && date > meeting.endDate) return null;
        if (happens(meeting, date, workDays)) return date;
    }
    return null;
}

/** The last one before `before`. */
export function lastBefore(meeting: Schedule, before: string, workDays: Days) {
    const start = meeting.endDate && meeting.endDate < before ? addDays(meeting.endDate, 1) : before;
    for (let step = 1; step <= FAR; step += 1) {
        const date = addDays(start, -step);
        if (date < meeting.startDate) return null;
        if (happens(meeting, date, workDays)) return date;
    }
    return null;
}

const nth = ["", "first", "second", "third", "fourth", "last"];

/** "Every Friday", "The first Monday of each month". */
export function repeatText({ startDate, repeats }: Schedule) {
    const day = formatDate(startDate, { weekday: "long" });
    if (repeats === "daily") return "Every working day";
    if (repeats === "weekly") return `Every ${day}`;
    if (repeats === "fortnightly") return `Every other ${day}`;
    if (repeats === "monthly") return `The ${nth[weekOfMonth(startDate)]} ${day} of each month`;
    return "Once";
}

const codes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** The same pattern for calendar apps. */
export function repeatRule({ startDate, repeats, endDate, time }: Schedule & Pick<Meeting, "time">, workDays: Days, timezone: string) {
    if (repeats === "once") return null;
    const day = codes[weekday(startDate)];
    const week = weekOfMonth(startDate);
    const rule = {
        daily: `FREQ=WEEKLY;BYDAY=${workDays.map((one) => codes[one]).join(",")}`,
        weekly: "FREQ=WEEKLY",
        fortnightly: "FREQ=WEEKLY;INTERVAL=2",
        monthly: `FREQ=MONTHLY;BYDAY=${week === 5 ? -1 : week}${day}`,
    }[repeats];
    return endDate ? `${rule};UNTIL=${momentOf(endDate, time, timezone).toISOString().replace(/[-:]|\.\d+/g, "")}` : rule;
}
