import type { Moon } from "../moon/moon";

const root = document.documentElement;
const one = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = one<HTMLCanvasElement>("#moon");
let moon: Moon | undefined;

/** Headings whose letters grow heavier where the light falls, from the right, like the moon behind them. */
const waxing = [...document.querySelectorAll<HTMLElement>("[data-wax]")].map((heading) => {
    const letters: { node: HTMLElement; at: number; weight: number }[] = [];
    if (!canvas || !root.classList.contains("live")) return { heading, letters, part: 0 };
    heading.setAttribute("aria-label", heading.textContent!.replace(/\s+/g, " ").trim());
    const lines = heading.innerHTML.split(/<br\s*\/?>/).map((line) => line.trim());
    heading.replaceChildren(...lines.map((line) => {
        const row = document.createElement("span");
        row.className = "row";
        row.ariaHidden = "true";
        const holder = document.createElement("i");
        holder.innerHTML = line;
        const total = holder.textContent!.length;
        let n = 0;
        holder.textContent!.split(" ").forEach((text, i, all) => {
            const word = document.createElement("span");
            word.className = "word";
            for (const letter of text) {
                const node = document.createElement("span");
                node.textContent = letter;
                word.append(node);
                letters.push({ node, at: n++ / Math.max(1, total - 1), weight: 0 });
            }
            n++;
            row.append(word, i < all.length - 1 ? " " : "");
        });
        return row;
    }));
    return { heading, letters, part: -1 };
});
const wax = (item: (typeof waxing)[number], part: number) => {
    if (Math.abs(part - item.part) < 0.002) return;
    item.part = part;
    const edge = 1.02 - part * 1.55;
    for (const letter of item.letters) {
        const x = Math.min(1, Math.max(0, (letter.at - edge) / 0.6)), weight = Math.round((230 + 570 * x * x * (3 - 2 * x)) / 8) * 8;
        if (weight !== letter.weight) { letter.weight = weight; letter.node.style.fontWeight = String(weight); }
    }
};

waxing.forEach((item) => { if (item.letters.length) wax(item, 0); });

// The menu steps aside while reading down, and comes back on the way up.
if (canvas) {
    let last = scrollY;
    addEventListener("scroll", () => {
        const gone = scrollY - last;
        if (Math.abs(gone) < 6) return;
        root.classList.toggle("reading", gone > 0 && scrollY > 200);
        root.classList.toggle("away", scrollY > 40);
        last = scrollY;
    }, { passive: true });
}

// The opening: drag to pass the day.
const dial = one<HTMLInputElement>("#hours");
let hoursNow = 0, hoursTo = 0;
const showHours = () => {
    const minutes = Math.round(hoursNow * 480), text = `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
    one("[data-hours]")!.textContent = text;
    dial!.style.setProperty("--part", String(hoursNow));
    dial!.setAttribute("aria-valuetext", `${text} worked`);
};
const started = performance.now();
const light = () => {
    hoursNow += (hoursTo - hoursNow) * (calm ? 1 : 0.055);
    if (dial && Math.abs(hoursTo - hoursNow) > 0.0004) showHours();
    for (const item of waxing) {
        if (!item.letters.length) continue;
        const box = item.heading.getBoundingClientRect();
        if (box.bottom < -50 || box.top > innerHeight + 50) continue;
        wax(item, item.heading.dataset.wax === "hours" ? hoursNow : calm ? 0.62 : Math.min(0.62, Math.max(0, (0.98 - box.top / innerHeight) * 1.05)));
    }
};

const marks = [...document.querySelectorAll<HTMLElement>("[data-at]")];
if (canvas && root.classList.contains("live")) import("../moon/moon").then(async ({ start }) => {
    moon = await start(canvas);
    one("[data-dial]")!.hidden = false;
    hoursTo = Number(dial!.value) / 480;
    if (calm) hoursNow = hoursTo;
    showHours();
    moon.setHours(hoursTo, calm);
    dial!.addEventListener("input", () => { hoursTo = Number(dial!.value) / 480; moon!.setHours(hoursTo); if (performance.now() - started > 3000) hoursNow += (hoursTo - hoursNow) * 0.5; showHours(); });
    moon.onFrame(({ day }) => {
        light();
        const minutes = Math.round(540 + day * 520);
        one("[data-now]")!.textContent = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
        marks.forEach((mark) => mark.toggleAttribute("data-past", day >= Number(mark.dataset.at)));
    });
}).catch((error) => { console.error(error); root.classList.remove("live"); waxing.forEach((item) => wax(item, 0.62)); });

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    button.hidden = !navigator.clipboard;
    button.addEventListener("click", async () => {
        const text = document.getElementById(button.dataset.copy!)!.innerText;
        const label = button.textContent;
        try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; } catch { button.textContent = "Select the text and copy it"; }
        setTimeout(() => (button.textContent = label), 2200);
    });
}

// Breaks: paid or unpaid.
document.querySelectorAll<HTMLInputElement>('[name="paid"]').forEach((input) => input.addEventListener("change", () => {
    one("[data-counts]")!.textContent = input.value === "paid" ? "8h 40m" : "8h 00m";
}));

// Leave: approve the request, and five days go dark.
const answer = (yes: boolean) => {
    one("[data-ask]")!.hidden = yes;
    one("[data-answer]")!.hidden = !yes;
    one("[data-month]")!.toggleAttribute("data-away", yes);
    one(yes ? "[data-undo]" : "[data-approve]")!.focus({ preventScroll: true });
};
one("[data-approve]")?.addEventListener("click", () => answer(true));
one("[data-undo]")?.addEventListener("click", () => answer(false));

// Roles: who can see what.
document.querySelectorAll<HTMLInputElement>('[name="role"]').forEach((input) => input.addEventListener("change", () => {
    document.querySelectorAll<HTMLElement>("[data-role]").forEach((panel) => panel.toggleAttribute("data-open", panel.dataset.role === input.value));
    moon?.setRole(input.value);
}));

// The app: one screen at a time.
const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
const open = (tab: HTMLElement) => tabs.forEach((other) => {
    const on = other === tab;
    other.setAttribute("aria-selected", String(on));
    other.tabIndex = on ? 0 : -1;
    document.getElementById(other.getAttribute("aria-controls")!)!.toggleAttribute("data-open", on);
});
tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => open(tab));
    tab.addEventListener("keydown", (event) => {
        const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        const next = tabs[(to + tabs.length) % tabs.length];
        open(next);
        next.focus();
    });
});
