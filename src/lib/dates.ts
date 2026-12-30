const formats = new Map<string, Intl.DateTimeFormat>();
/** Building a formatter is slow, and an export needs hundreds of thousands of dates, so each kind is built once. */
const format = (locale: string, options: Intl.DateTimeFormatOptions) => {
    const key = locale + JSON.stringify(options);
    let found = formats.get(key);
    if (!found) formats.set(key, (found = new Intl.DateTimeFormat(locale, options)));
    return found;
};

/** Calendar dates are plain "YYYY-MM-DD" strings, so they never shift between time zones. */
const DAY = 86_400_000;
const parse = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** A real date in a year someone could mean. Years far away are typing mistakes. */
export const isDate = (value: unknown): value is string =>
    typeof value === "string" && /^(19|20)\d{2}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parse(value)) && iso(parse(value)) === value;

/** Browsers and servers don't always list the same names (Asia/Kolkata or Asia/Calcutta), so any name the server understands is fine. */
export const isTimezone = (value: string) => {
    if (!/^[A-Za-z]+([_/+-][A-Za-z0-9]+)*$/.test(value)) return false; // offsets such as "+05:30" mean the opposite to Postgres
    try {
        return Boolean(format("en-GB", { timeZone: value }));
    } catch {
        return false;
    }
};

export const addDays = (date: string, days: number) => iso(parse(date) + days * DAY);
export const weekday = (date: string) => new Date(parse(date)).getUTCDay();
/** Monday of the week containing `date`. */
export const weekStart = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

/** The last working day of a week, where weekly work is usually due. */
export const lastWorkday = (monday: string, workDays: number[]) => {
    const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
    return days.findLast((day) => workDays.includes(weekday(day))) ?? days[6];
};

export const todayIn = (timezone: string, now = new Date()) => format("en-CA", { timeZone: timezone }).format(now);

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
    format("en-GB", { ...options, timeZone: "UTC" }).format(parse(date));

export const formatRange = (start: string, end: string) => (start === end ? formatDate(start) : `${formatDate(start)} to ${formatDate(end)}`);

export const formatTime = (at: Date, timezone: string) =>
    format("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(at);

/** The moment a clock in this time zone shows this date and time. */
export function momentOf(date: string, time: string, timezone: string) {
    const wanted = Date.parse(`${date}T${time}:00Z`);
    const shown = (ms: number) => Date.parse(`${todayIn(timezone, new Date(ms))}T${formatTime(new Date(ms), timezone)}:00Z`);
    const close = wanted - (shown(wanted) - wanted);
    return new Date(close - (shown(close) - wanted)); // again, in case the clocks change in between
}

export const formatStamp = (at: Date, timezone: string) =>
    format("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(at);

/** For short stretches such as breaks: "12m", then "1h 05m". */
export const formatShort = (seconds: number) => (seconds < 3600 ? `${Math.floor(seconds / 60)}m` : formatDuration(seconds));

export function formatDuration(seconds: number) {
    const minutes = Math.floor(seconds / 60);
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
