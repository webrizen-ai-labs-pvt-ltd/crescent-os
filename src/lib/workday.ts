import { cache } from "react";
import { formatTime, todayIn } from "./dates";
import { entriesBetween, openEntry } from "./queries";

export type Workday = {
    /** Worked today, without unpaid breaks. */
    seconds: number;
    state: "work" | "break" | null;
    since: string | null;
    /** Whether worked time is growing right now. True on a paid break too. */
    counting: boolean;
    /** Length of the current break. */
    pause: number;
    /** All of today's breaks. */
    rest: number;
    hoursPerDay: number;
};

/** Today's time for one person. The menu and the page share it, so their clocks always agree. */
export const workday = cache(async (employeeId: string, timezone: string, hoursPerDay: number): Promise<Workday> => {
    const today = todayIn(timezone);
    const [entries, open] = await Promise.all([entriesBetween(employeeId, today, today, timezone), openEntry(employeeId)]);
    // An entry left open overnight still counts in the timer, or it would show 0 while running.
    const all = open && !entries.some((entry) => !entry.endedAt) ? [...entries, open] : entries;
    return {
        seconds: all.reduce((sum, entry) => sum + entry.worked, 0),
        state: open?.kind ?? null,
        since: open ? formatTime(open.startedAt, timezone) : null,
        counting: Boolean(open?.paid),
        pause: open?.kind === "break" ? open.seconds : 0,
        rest: all.reduce((sum, entry) => sum + (entry.kind === "break" ? entry.seconds : 0), 0),
        hoursPerDay,
    };
});
