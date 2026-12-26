"use client";

import { createContext, type ReactNode, use, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { formatDuration, formatShort } from "@/lib/dates";
import type { Workday } from "@/lib/workday";
import { cx } from "@/utils/cx";
import { DayRing } from "./logo";
import type { hangMoon } from "./moon-model";

type Clock = Workday & { ready: boolean };
const DayContext = createContext<Clock>({ seconds: 0, state: null, since: null, counting: false, pause: 0, rest: 0, hoursPerDay: 8, ready: false });
/** The viewer's own clock, counting while they work. */
export const useDay = () => use(DayContext);

/** Marks where the moon hangs on this page. Shows a flat dial until the model is ready, or if it can't run. */
export function MoonSpot({ className }: { className?: string }) {
    const { seconds, hoursPerDay, ready } = useDay();
    return (
        <div data-moon className={cx("pointer-events-none aspect-square rounded-full", className)}>
            {!ready && <span className="flex size-full items-center justify-center rounded-full pane"><DayRing done={seconds / (hoursPerDay * 3600)} className="size-[80%]" /></span>}
        </div>
    );
}

/** Tall enough for the biggest moon and its glow. */
const REACH = 780;

/** Hangs one medal over the whole app. It glides to the spot on each page and lights up with the working day. */
export function MoonSky({ day, children }: { day: Workday; children: ReactNode }) {
    const path = usePathname();
    const router = useRouter();
    const { resolvedTheme } = useTheme();
    const [extra, setExtra] = useState(0);
    const [ready, setReady] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const handle = useRef<HTMLButtonElement>(null);
    const model = useRef<ReturnType<typeof hangMoon>>(null);
    const press = useRef<{ x: number; y: number; moved: boolean }>(null);
    const running = day.state !== null;
    const resting = day.state === "break";
    const home = path === "/";

    useEffect(() => {
        setExtra(0);
        if (!running) return;
        const started = Date.now();
        const timer = setInterval(() => setExtra((Date.now() - started) / 1000), 1000);
        return () => clearInterval(timer);
    }, [day.state, running, day.seconds, day.pause, day.rest]);
    const seconds = day.seconds + (day.counting ? extra : 0);
    const pause = resting ? day.pause + extra : 0;
    const rest = day.rest + (resting ? extra : 0);
    const part = seconds / (day.hoursPerDay * 3600);

    const latest = useRef({ part, state: day.state, dark: false });
    latest.current = { part, state: day.state, dark: resolvedTheme === "dark" };
    const aim = useRef(() => {});
    useEffect(() => {
        let gone = false;
        const page = box.current!.parentElement!;
        const measure = () => {
            const sky = box.current, moon = model.current;
            if (!sky || !moon) return;
            const width = page.offsetWidth;
            const spot = document.querySelector("[data-moon]")?.getBoundingClientRect();
            const frame = sky.getBoundingClientRect();
            if (canvas.current!.offsetWidth !== width || !canvas.current!.dataset.sized) {
                canvas.current!.style.width = `${width}px`;
                canvas.current!.dataset.sized = "yes";
                moon.size(width, REACH);
            }
            moon.aim(spot
                ? { x: spot.left + spot.width / 2 - (frame.right - width), y: spot.top + spot.height / 2 - frame.top, r: spot.width / 2 }
                : { x: width - 120, y: -200, r: 60 });
        };
        aim.current = measure;
        const watch = new ResizeObserver(measure);
        watch.observe(page);
        page.addEventListener("animationend", measure);
        import("./moon-model").then(({ hangMoon }) => {
            if (gone) return;
            model.current = hangMoon(canvas.current!, {
                still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
                onMove: ({ x, y, r }) => {
                    const grip = handle.current;
                    if (!grip) return;
                    grip.style.width = grip.style.height = `${r * 2}px`;
                    grip.style.transform = `translate(${x - r - canvas.current!.offsetWidth}px, ${y - r}px)`;
                },
            });
            model.current.theme(latest.current.dark);
            model.current.time(latest.current.part, latest.current.state);
            measure();
            setReady(true);
        }).catch(() => {}); // No WebGL: the flat dial stays.
        return () => { gone = true; watch.disconnect(); page.removeEventListener("animationend", measure); model.current?.stop(); model.current = null; };
    }, []);
    useEffect(() => aim.current(), [path, ready]);
    useEffect(() => model.current?.theme(resolvedTheme === "dark"), [resolvedTheme]);
    useEffect(() => model.current?.time(part, day.state), [part, day.state]);

    const point = (event: React.PointerEvent) => {
        const frame = canvas.current!.getBoundingClientRect();
        return { x: event.clientX - frame.left, y: event.clientY - frame.top };
    };
    const state = resting ? "On a break" : running ? "Working" : "Not working";
    return (
        <DayContext value={{ ...day, seconds, pause, rest, ready }}>
            {children}
            <div ref={box} className="pointer-events-none absolute inset-0 z-5 overflow-clip">
                <canvas ref={canvas} aria-hidden="true" className="absolute top-0 right-0" style={{ height: REACH }} />
                <button ref={handle} type="button" hidden={!ready} aria-label={`${state}, ${formatDuration(seconds)} today. ${home ? "Spin the moon" : "Go to your day"}`}
                    onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); press.current = { x: event.clientX, y: event.clientY, moved: false }; }}
                    onPointerMove={(event) => {
                        const from = press.current;
                        if (!from) return;
                        from.moved ||= Math.hypot(event.clientX - from.x, event.clientY - from.y) > 5;
                        if (from.moved) model.current?.hold(point(event));
                    }}
                    onPointerUp={() => model.current?.hold(null)}
                    onPointerCancel={() => { press.current = null; model.current?.hold(null); }}
                    onClick={() => {
                        const dragged = press.current?.moved;
                        press.current = null;
                        if (dragged) return;
                        if (home) model.current?.spin();
                        else router.push("/");
                    }}
                    className="pointer-events-auto absolute top-0 left-full cursor-grab touch-pan-y rounded-full outline-offset-4 outline-focus-ring focus-visible:outline-2 active:cursor-grabbing">
                    {!home && (
                        <span aria-hidden="true" className="absolute top-full left-1/2 mt-2 flex -translate-x-1/2 items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-primary tabular-nums max-md:text-xs">
                            <span className={cx("size-2 rounded-full", resting ? "bg-[#f0962e]" : running ? "bg-[#1f9d61]" : "bg-neutral-400")} />{resting ? `Break ${formatShort(pause)}` : formatDuration(seconds)}
                        </span>
                    )}
                </button>
            </div>
        </DayContext>
    );
}
