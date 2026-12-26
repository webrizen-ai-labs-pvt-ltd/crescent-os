import { formatDate, formatDuration, formatShort } from "@/lib/dates";
import { cx } from "@/utils/cx";

/** Seven glass tubes. A full tube is a full working day. */
export function Week({ days, today, hoursPerDay, className }: { days: { day: string; seconds: number; rest?: number }[]; today: string; hoursPerDay: number; className?: string }) {
    return (
        <ol className={cx("grid grid-cols-7 gap-1.5 sm:gap-3", className)}>
            {days.map(({ day, seconds, rest }) => {
                const done = Math.min(1, seconds / (hoursPerDay * 3600));
                return (
                    <li key={day} aria-current={day === today ? "date" : undefined} className="flex min-w-0 flex-col items-center gap-2.5">
                        <span className="relative h-32 w-full max-w-11 overflow-hidden rounded-full well" aria-hidden="true">
                            {seconds > 0 && <span className="absolute inset-x-1 bottom-1 rounded-full pill-ink" style={{ height: `max(calc(${done * 100}% - 0.5rem), 2rem)` }} />}
                        </span>
                        <span className="text-center text-xs sm:text-sm">
                            <span className={cx("block", day === today ? "font-semibold text-primary" : "text-tertiary")}>{formatDate(day, { weekday: "short" })}<span className="max-sm:sr-only"> {Number(day.slice(8))}</span></span>
                            <span className="block text-xs text-tertiary tabular-nums">{seconds ? formatDuration(seconds) : <><span aria-hidden="true">–</span><span className="sr-only">Nothing recorded</span></>}</span>
                            {rest ? <span className="block text-xs text-tertiary tabular-nums max-sm:sr-only">{formatShort(rest)} break</span> : null}
                        </span>
                    </li>
                );
            })}
        </ol>
    );
}
