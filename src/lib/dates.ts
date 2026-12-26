/** Calendar dates are plain "YYYY-MM-DD" strings, so they never shift between time zones. */
const DAY = 86_400_000;
const parse = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const isDate = (value: unknown): value is string =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parse(value)) && iso(parse(value)) === value;

export const addDays = (date: string, days: number) => iso(parse(date) + days * DAY);
export const weekday = (date: string) => new Date(parse(date)).getUTCDay();
/** Monday of the week containing `date`. */
export const weekStart = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

export const todayIn = (timezone: string, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now);

export function countWorkingDays(start: string, end: string, workDays: number[], holidays: Iterable<string>) {
    const off = new Set(holidays);
    let count = 0;
    for (let ms = parse(start); ms <= parse(end); ms += DAY) {
        const day = iso(ms);
        if (workDays.includes(weekday(day)) && !off.has(day)) count += 1;
    }
    return count;
}

export const formatDate = (date: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
    new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(parse(date));

export const formatRange = (start: string, end: string) => (start === end ? formatDate(start) : `${formatDate(start)} to ${formatDate(end)}`);

export const formatTime = (at: Date, timezone: string) =>
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(at);

export const formatStamp = (at: Date, timezone: string) =>
    new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(at);

/** For short stretches such as breaks: "12m", then "1h 05m". */
export const formatShort = (seconds: number) => (seconds < 3600 ? `${Math.floor(seconds / 60)}m` : formatDuration(seconds));

export function formatDuration(seconds: number) {
    const minutes = Math.floor(seconds / 60);
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
