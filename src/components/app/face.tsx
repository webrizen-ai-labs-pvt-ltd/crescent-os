import type { Employee } from "@/db/schema";
import { cx } from "@/utils/cx";

/** Pale tints of the folder light, all light enough for black initials. */
const tints = [
    "from-[#eef4fd] to-[#9dc0ee]", "from-[#f3f1fd] to-[#b3abec]", "from-[#fdf3e2] to-[#efc27e]",
    "from-[#fdeeea] to-[#f0a08f]", "from-[#eef7f4] to-[#9ccabb]", "from-[#f7f7f9] to-[#b9b9c4]",
];
const sizes = { xs: "size-7 text-[0.6875rem]", sm: "size-9 text-xs", md: "size-11 text-sm", lg: "size-14 text-lg", xl: "size-20 text-display-xs" };

export function Face({ person, size = "sm", className }: { person: Pick<Employee, "firstName" | "lastName">; size?: keyof typeof sizes; className?: string }) {
    const name = `${person.firstName} ${person.lastName}`;
    const pick = [...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 7) % tints.length;
    return (
        <span aria-hidden="true" className={cx("inline-flex shrink-0 items-center justify-center rounded-full bg-linear-to-br font-semibold tracking-tight text-neutral-950 shadow-[inset_0_0_0_1px_rgb(255_255_255/.75),inset_0_-3px_6px_-2px_rgb(30_30_45/.18),0_2px_5px_-1px_rgb(30_30_45/.3)]", tints[pick], sizes[size], className)}>
            {[person.firstName, person.lastName].map((part) => [...part][0] ?? "").join("").toUpperCase()}
        </span>
    );
}
