import { ringSegments, smallRingSegments, wordmark } from "@/brand/paths";
import { cx } from "@/utils/cx";

/** The horizontal logo with the simplified ring, which stays crisp at interface sizes. */
export const CrescentLogo = ({ className }: { className?: string }) => (
    <svg viewBox="0 0 1035 200" role="img" aria-label="Crescent OS" className={cx("h-6 w-auto shrink-0 fill-current text-primary", className)}>
        <path d={smallRingSegments.join("")} />
        <path d={wordmark} />
    </svg>
);

export const CrescentMark = ({ className }: { className?: string }) => (
    <svg viewBox="0 0 200 200" role="img" aria-label="Crescent OS" className={cx("shrink-0 fill-current text-primary", className)}><path d={smallRingSegments.join("")} /></svg>
);

/**
 * The brand ring as a progress dial. Segments light up clockwise from the thin tip,
 * so the working day grows the way the crescent does.
 */
export function DayRing({ done, small, className }: { done: number; small?: boolean; className?: string }) {
    const segments = small ? smallRingSegments : ringSegments;
    const tip = small ? 11 : 22;
    const lit = Math.floor(Math.min(1, Math.max(0, done)) * segments.length + 1e-9);
    return (
        <svg viewBox="0 0 200 200" aria-hidden="true" className={cx("shrink-0", className)}>
            {segments.map((_, order) => (
                <path key={order} d={segments[(tip + order) % segments.length]}
                    className={cx("transition-colors duration-500 motion-reduce:transition-none", order < lit ? "fill-neutral-950 dark:fill-white" : "fill-neutral-950/10 dark:fill-white/12")} />
            ))}
        </svg>
    );
}
