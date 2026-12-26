"use client";

import { clockIn, clockOut, endBreak, startBreak } from "@/actions/attendance";
import type { Light } from "@/brand/light";
import { formatDuration, formatShort } from "@/lib/dates";
import { cx } from "@/utils/cx";
import { ActionButton } from "./action-form";
import { LiveLight } from "./live-light";
import { MoonSpot, useDay } from "./moon";

const two = (value: number) => String(value).padStart(2, "0");

/** The day in big numbers, with the moon hanging in front of the light. The light follows the time of day. */
export function ClockCard({ art }: { art: Light }) {
    const { seconds, state, since, counting, pause, rest, hoursPerDay } = useDay();
    const minutes = Math.floor(seconds / 60);
    const left = Math.ceil((hoursPerDay * 3600 - seconds) / 60) * 60;
    return (
        <section className="relative isolate flex items-center justify-between gap-6 overflow-hidden pane p-7 max-sm:min-h-104 max-sm:items-end sm:min-h-96 sm:p-12">
            <LiveLight art={art} className="absolute inset-px -z-1 rounded-[1.7rem] mask-b-from-25% mask-b-to-52% sm:left-[26%] sm:rounded-l-none sm:mask-b-from-100% sm:mask-b-to-100% sm:mask-l-from-50% sm:mask-l-to-97%" />
            <div className="flex flex-col items-start gap-6">
                <div>
                    <h2 className="text-md font-medium text-secondary">{state === "break"
                        ? <span className="flex items-center gap-2.5"><span aria-hidden="true" className="size-2.5 rounded-full bg-[#f0962e]" />On a break, {formatShort(pause)}</span>
                        : state ? `Working since ${since}` : "Your day"}</h2>
                    <p className={cx("mt-3 text-[clamp(4rem,7.5vw,7rem)] leading-none font-semibold tracking-[-0.035em] tabular-nums transition-colors duration-500", state && !counting ? "text-tertiary" : "text-primary")}>
                        <span className="sr-only">{formatDuration(seconds)} worked today</span>
                        <span aria-hidden="true" className="flex items-baseline">
                            {Math.floor(minutes / 60)}<span className="relative -top-[0.06em] mx-[0.04em] font-medium text-quaternary">:</span>{two(minutes % 60)}
                            <span className="ml-[0.4em] text-[0.32em] font-medium tracking-normal text-tertiary">{two(Math.floor(seconds) % 60)}</span>
                        </span>
                    </p>
                    <p className="mt-4 text-md text-secondary">{left > 0 ? `${formatDuration(left)} left of ${hoursPerDay} hours` : `Your ${hoursPerDay} hours are done`}{rest >= 60 && state !== "break" && `, ${formatShort(rest)} on breaks`}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                    {!state && <ActionButton key="in" action={clockIn} size="xl">Clock in</ActionButton>}
                    {state === "work" && <ActionButton key="pause" action={startBreak} size="xl">Take a break</ActionButton>}
                    {state === "break" && <ActionButton key="back" action={endBreak} size="xl">Back to work</ActionButton>}
                    {state && <ActionButton key="out" action={clockOut} size="xl" color="secondary">Clock out</ActionButton>}
                </div>
            </div>
            <MoonSpot className="w-40 shrink-0 max-sm:absolute max-sm:top-8 max-sm:right-7 sm:mr-[4%] sm:w-72" />
        </section>
    );
}
