"use client";

import { Calendar, Clock, File06, HomeLine, LogOut01, Settings01, Users01 } from "@untitledui/icons";
import { usePathname } from "next/navigation";
import { signOut } from "@/actions/access";
import { MobileNavigationHeader } from "@/components/application/app-navigation/base-components/mobile-header";
import { NavItemBase } from "@/components/application/app-navigation/base-components/nav-item";
import { NavList } from "@/components/application/app-navigation/base-components/nav-list";
import { Avatar } from "@/components/base/avatar/avatar";
import { Button } from "@/components/base/buttons/button";
import { CrescentLogo } from "./logo";

export function Sidebar({ companyName, name, email, initials, waiting, hr, admin }: {
    companyName: string; name: string; email: string; initials: string; waiting: number; hr: boolean; admin: boolean;
}) {
    const path = usePathname();
    const items = [
        { label: "Home", href: "/", icon: HomeLine },
        { label: "People", href: "/people", icon: Users01 },
        { label: "Attendance", href: "/attendance", icon: Clock },
        { label: "Leave", href: "/leave", icon: Calendar, badge: waiting || undefined },
        ...(hr ? [{ label: "Settings", href: "/settings", icon: Settings01 }] : []),
        ...(admin ? [{ label: "Audit log", href: "/audit", icon: File06 }] : []),
    ];
    const active = path === "/" ? "/" : `/${path.split("/")[1]}`;
    const content = (
        <div className="flex h-full w-full flex-col border-secondary bg-primary pt-5 lg:w-66 lg:border-r">
            <div className="px-5">
                <CrescentLogo />
                <p className="mt-2 truncate text-sm text-tertiary">{companyName}</p>
            </div>
            <nav aria-label="Main"><NavList items={items} activeUrl={active} /></nav>
            <div className="mt-auto flex items-center gap-1 border-t border-secondary p-3">
                <div className="min-w-0 flex-1">
                    <NavItemBase type="link" href="/account" current={active === "/account"} aria-label={`Your account, ${email}`}
                        icon={() => <Avatar size="xs" initials={initials} className="mr-2" />}>{name}</NavItemBase>
                </div>
                <form action={signOut}><Button type="submit" size="sm" color="tertiary" iconLeading={LogOut01} aria-label="Sign out" /></form>
            </div>
        </div>
    );
    return (
        <>
            {/* The key closes the mobile menu after moving to another page. */}
            <MobileNavigationHeader key={path}>{content}</MobileNavigationHeader>
            <div className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex">{content}</div>
        </>
    );
}
