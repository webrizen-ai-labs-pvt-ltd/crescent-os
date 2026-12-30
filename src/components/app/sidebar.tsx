"use client";

import { type ReactNode, useState } from "react";
import { BookOpen01, Briefcase01, Calendar, CheckDone01, Clock, File06, Folder, HomeLine, MessageChatCircle, LayoutLeft, LogOut01, Settings01, UserPlus01, Users01 } from "@untitledui/icons";
import { usePathname, useSearchParams } from "next/navigation";
import { Button as AriaButton, Link } from "react-aria-components";
import { signOut } from "@/actions/access";
import { MobileNavigationHeader } from "@/components/application/app-navigation/base-components/mobile-header";
import type { Workday } from "@/lib/workday";
import { cx } from "@/utils/cx";
import { Face } from "./face";
import { CrescentLogo, CrescentMark } from "./logo";
import { MoonSky } from "./moon";
import { ThemeSwitch } from "./theme-switch";
import { type Place, QuickSearch } from "./quick-search";

type Child = { label: string; param: string };
type Item = Place & { badge?: number; param?: string; children?: Child[] };

const round = "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-secondary outline-focus-ring transition hover:bg-secondary_hover focus-visible:outline-2";

/** The frame of the app: a floating glass menu that folds down to icons, and the page beside it. */
export function Shell({ companyName, person, waiting, steps, work, teamWork, manager, hr, admin, startSmall, day, children }: {
    companyName: string; person: { firstName: string; lastName: string; email: string }; waiting: number; steps: number; work: number; teamWork: boolean; manager: boolean; hr: boolean; admin: boolean; startSmall: boolean; day: Workday; children: ReactNode;
}) {
    const path = usePathname();
    const params = useSearchParams();
    const [small, setSmall] = useState(startSmall);
    const items: Item[] = [
        { label: "Home", href: "/", icon: HomeLine },
        { label: "Work", href: "/work", icon: Briefcase01, badge: work, param: "view", children: [{ label: "Yours", param: "me" }, ...(teamWork ? [{ label: "Team", param: "team" }] : []), { label: "Projects", param: "projects" }] },
        { label: "Meetings", href: "/meetings", icon: MessageChatCircle },
        { label: "People", href: "/people", icon: Users01 },
        { label: "Attendance", href: "/attendance", icon: Clock },
        { label: "Leave", href: "/leave", icon: Calendar, badge: waiting },
        { label: "Documents", href: "/documents", icon: Folder, param: "folder", children: [{ label: "Company", param: "company" }, { label: "Yours", param: "me" }, ...(hr ? [{ label: "Team", param: "team" }] : [])] },
        ...(manager ? [{ label: "Onboarding", href: "/onboarding", icon: CheckDone01, badge: steps }] : []),
        ...(hr ? [{
            label: "Settings", href: "/settings", icon: Settings01, param: "section",
            children: [...(admin ? [{ label: "Company", param: "company" }] : []), { label: "Leave types", param: "leave" }, { label: "Holidays", param: "holidays" }, { label: "Departments", param: "departments" }, ...(admin ? [{ label: "Email", param: "email" }] : [])],
        }] : []),
        ...(admin ? [{ label: "Audit log", href: "/audit", icon: File06 }] : []),
        { label: "User manual", href: "/manual", icon: BookOpen01 },
    ];
    const places: Place[] = [...items, ...(hr ? [{ label: "Add a person", href: "/people/new", icon: UserPlus01 }] : []), { label: "Your account", href: "/account", icon: Settings01 }];
    const active = path === "/" ? "/" : `/${path.split("/")[1]}`;
    const fold = () => {
        document.cookie = `menu=${small ? "wide" : "small"}; path=/; max-age=31536000; samesite=lax`;
        setSmall(!small);
    };

    const menu = (tight: boolean, foldable: boolean) => (
        <div className={cx("flex h-full flex-col gap-4 overflow-x-hidden overflow-y-auto pane p-4 scrollbar-hide", tight ? "w-19 items-center" : "w-full")}>
            <div className={cx("flex items-center justify-between", tight ? "flex-col gap-1" : "pl-2.5")}>
                {tight ? <CrescentMark className="my-2 size-7" /> : <CrescentLogo />}
                {foldable && <AriaButton onPress={fold} aria-label={tight ? "Widen menu" : "Fold menu"} aria-expanded={!tight} className={round}><LayoutLeft className="size-5" /></AriaButton>}
            </div>
            <QuickSearch places={places} small={tight} />
            <nav aria-label="Main">
                <ul className="flex flex-col gap-1">
                    {items.map(({ label, href, icon: Icon, badge, param, children }) => {
                        const current = active === href;
                        const chosen = (param && params.get(param)) || children?.[0]?.param;
                        return (
                            <li key={href}>
                                <Link href={href} aria-label={tight ? label : undefined} aria-current={current ? "page" : undefined}
                                    className={cx("relative flex h-11 items-center gap-3 rounded-full text-sm font-medium outline-focus-ring transition focus-visible:outline-2", tight ? "w-11 justify-center" : "px-4", current ? "pill-ink" : "text-secondary hover:bg-secondary_hover hover:text-primary")}>
                                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                                    {!tight && <span className="flex-1 truncate">{label}</span>}
                                    {badge ? (tight
                                        ? <span className="absolute top-2 right-2 size-2.5 rounded-full bg-[#e4552f] ring-2 ring-white dark:ring-neutral-900"><span className="sr-only">{badge} waiting</span></span>
                                        : <span className={cx("flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold", current ? "bg-white/20 dark:bg-black/12" : "pill-ink")}>{badge}<span className="sr-only"> waiting</span></span>) : null}
                                </Link>
                                {current && children && !tight && (
                                    <ul className="relative mt-1.5 mb-1.5 ml-6 flex flex-col gap-0.5 border-l border-primary pl-3">
                                        {children.map((child) => {
                                            const on = chosen === child.param || (child.param === "team" && href === "/documents" && !["company", "me"].includes(chosen!));
                                            return <li key={child.param}><Link href={`${href}?${param}=${child.param}`} aria-current={on ? "true" : undefined} className={cx("flex h-9 items-center rounded-full px-4 text-sm font-medium outline-focus-ring transition focus-visible:outline-2", on ? "pill-glass text-primary" : "text-tertiary hover:text-primary")}>{child.label}</Link></li>;
                                        })}
                                    </ul>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </nav>
            <div className={cx("mt-auto flex flex-col gap-3", !tight && "w-full")}>
                <ThemeSwitch upright={tight} />
                <div className="rule-fade" />
                <div className={cx("flex items-center gap-1", tight && "flex-col")}>
                    <Link href="/account" aria-label={`Your account, ${person.email}`} aria-current={active === "/account" ? "page" : undefined} className={cx("flex min-w-0 items-center gap-3 rounded-full outline-focus-ring transition hover:bg-secondary_hover focus-visible:outline-2", tight ? "p-1" : "flex-1 p-1.5 pr-3", active === "/account" && "bg-secondary_hover")}>
                        <Face person={person} />
                        {!tight && <span className="min-w-0 text-sm"><span className="block truncate font-semibold text-primary">{person.firstName} {person.lastName}</span><span className="block truncate text-xs text-tertiary">{companyName}</span></span>}
                    </Link>
                    <form action={signOut}><AriaButton type="submit" aria-label="Sign out" className={round}><LogOut01 className="size-5" /></AriaButton></form>
                </div>
            </div>
        </div>
    );
    return (
        <div className={cx("relative min-h-dvh transition-[padding] duration-300 motion-reduce:transition-none", small ? "lg:pl-27" : "lg:pl-76")}>
            {/* The key closes the mobile menu after moving to another page. */}
            <MobileNavigationHeader key={`${path}?${params}`}>{menu(false, false)}</MobileNavigationHeader>
            <div className={cx("fixed inset-y-4 left-4 z-20 max-lg:hidden", small ? "w-19" : "w-68")}>{menu(small, true)}</div>
            <main className="px-4 pt-6 pb-10 sm:px-8 lg:pt-8 lg:pr-10"><MoonSky day={day}>{children}</MoonSky></main>
        </div>
    );
}
