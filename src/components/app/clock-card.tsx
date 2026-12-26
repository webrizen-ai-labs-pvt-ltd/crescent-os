"use client";

import { useEffect, useState } from "react";
import { clockIn, clockOut } from "@/actions/attendance";
import { formatDuration } from "@/lib/dates";
import { ActionButton } from "./action-form";
import { DayRing } from "./logo";

export function ClockCard({ seconds, since, hoursPerDay }: { seconds: number; since: string | null; hoursPerDay: number }) {
    const [extra, setExtra] = useState(0);
    const running = since !== null;
    useEffect(() => {
        setExtra(0);
        if (!running) return;
        const started = Date.now();
        const timer = setInterval(() => setExtra((Date.now() - started) / 1000), 1000);
        return () => clearInterval(timer);
    }, [running, seconds]);
    const total = seconds + extra;
    return (
        <section className="flex flex-col items-center gap-6 rounded-2xl bg-primary p-6 shadow-xs ring-1 ring-secondary sm:flex-row sm:gap-8 sm:p-8">
            <DayRing done={total / (hoursPerDay * 3600)} className="size-36" />
            <div className="flex flex-col items-center gap-4 sm:items-start">
                <div className="text-center sm:text-left">
                    <h2 className="text-sm font-medium text-tertiary">{running ? `Working since ${since}` : "Your day"}</h2>
                    <p className="text-display-md font-semibold text-primary tabular-nums">{formatDuration(total)}</p>
                    <p className="text-sm text-tertiary">of {hoursPerDay} hours</p>
                </div>
                {running
                    ? <ActionButton key="out" action={clockOut} size="lg" color="secondary">Clock out</ActionButton>
                    : <ActionButton key="in" action={clockIn} size="lg">Clock in</ActionButton>}
            </div>
        </section>
    );
}
