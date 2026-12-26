import type { ReactNode } from "react";
import { Link } from "@/components/app/link";
import { type Light, light } from "@/brand/light";
import { cx } from "@/utils/cx";

const back = "M22 0H378Q400 0 400 24V300H0V24Q0 0 22 0Z";
const front = "M0 28Q0 0 28 0H142C166 0 172 9 186 23C199 36 206 41 226 41H374Q401 41 399 68L389 190Q386 215 360 215H40Q14 215 11 190Z";

/** Shapes for the folders. Put this once on any page that shows them. */
export const FolderShapes = () => (
    <svg aria-hidden="true" className="absolute size-0">
        <clipPath id="folder-front" clipPathUnits="objectBoundingBox"><path d={front} transform="scale(.0025 .004651)" /></clipPath>
        <clipPath id="folder-back" clipPathUnits="objectBoundingBox"><path d={back} transform="scale(.0025 .003333)" /></clipPath>
    </svg>
);

const sheets = ["left-[12%] -rotate-5 group-hover:-translate-y-[9%] group-hover:-rotate-7", "left-[40%] top-[1%] rotate-4 group-hover:-translate-y-[13%] group-hover:rotate-6", "left-[26%] top-[-3%] rotate-1 group-hover:-translate-y-[17%]"];

/** A glass folder with light inside. Papers show how full it is, and it opens a little when you point at it. */
export function Folder({ art, href, title, detail, count, current, children }: {
    art: Light; href: string; title: string; detail: string; count: number; current?: boolean; children?: ReactNode;
}) {
    return (
        <Link href={href} aria-current={current ? "true" : undefined} aria-label={`${title}, ${detail}`}
            className={cx("group relative block rounded-[2rem] p-5 pt-7 outline-focus-ring transition duration-300 focus-visible:outline-2", current ? "pane" : "hover:bg-white/25 dark:hover:bg-white/4")}>
            <span className="relative block aspect-[4/3] drop-shadow-[0_18px_18px_rgb(30_30_45/.24)] perspective-[900px] dark:drop-shadow-[0_18px_22px_rgb(0_0_0/.7)]">
                <span className="absolute inset-x-[4%] top-[9%] bottom-[14%] bg-cover bg-center [clip-path:url(#folder-back)]" style={{ backgroundImage: `url(${light[art].src})` }} />
                {sheets.slice(0, Math.min(count, 3)).map((place) => (
                    <span key={place} className={cx("absolute top-[3%] h-[70%] w-[47%] rounded-xl bg-linear-to-b from-white to-[#e9e9ee] shadow-[0_2px_10px_rgb(30_30_45/.22)] transition duration-500 ease-out motion-reduce:transition-none", place)}>
                        <span className="mt-[14%] ml-[13%] block h-1 w-[46%] rounded-full bg-neutral-300" /><span className="mt-[7%] ml-[13%] block h-1 w-[70%] rounded-full bg-neutral-200" /><span className="mt-[5%] ml-[13%] block h-1 w-[62%] rounded-full bg-neutral-200" />
                    </span>
                ))}
                <span className="absolute inset-x-0 bottom-0 h-[71.6%] origin-bottom transition duration-500 ease-out group-hover:transform-[rotateX(-13deg)] motion-reduce:transition-none">
                    <span className="absolute inset-0 bg-linear-to-b from-white/30 via-white/55 to-white/90 backdrop-blur-lg [clip-path:url(#folder-front)] dark:from-black/25 dark:via-black/50 dark:to-black/80" />
                    <svg aria-hidden="true" viewBox="0 0 400 215" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible fill-none stroke-white/85 dark:stroke-white/25"><path d={front} strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>
                    <span className="absolute inset-x-[8%] bottom-[11%] flex items-end justify-between gap-3">
                        <span className="min-w-0"><span className="block truncate text-lg leading-6 font-semibold tracking-tight text-primary">{title}</span><span className="block truncate text-sm text-secondary">{detail}</span></span>
                        {children}
                    </span>
                </span>
            </span>
        </Link>
    );
}
