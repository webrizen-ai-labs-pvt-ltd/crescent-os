"use client";

import { useSyncExternalStore } from "react";
import { Monitor01, Moon01, Sun } from "@untitledui/icons";
import { useTheme } from "next-themes";
import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { cx } from "@/utils/cx";

const looks = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon01 },
    { id: "system", label: "Match device", icon: Monitor01 },
];
const never = () => () => {};

/** Light, dark or whatever the device uses. Remembered on this device. */
export function ThemeSwitch({ upright }: { upright?: boolean }) {
    const { theme, setTheme } = useTheme();
    // The server can't know the choice, so nothing is marked until the browser takes over.
    const loaded = useSyncExternalStore(never, () => true, () => false);
    return (
        <ToggleButtonGroup aria-label="Theme" orientation={upright ? "vertical" : "horizontal"} disallowEmptySelection selectedKeys={loaded && theme ? [theme] : []} onSelectionChange={([look]) => setTheme(String(look))}
            className={cx("flex gap-1 rounded-full well p-1", upright ? "flex-col" : "w-full")}>
            {looks.map(({ id, label, icon: Icon }) => (
                <ToggleButton key={id} id={id} aria-label={label} className={({ isSelected }) => cx("flex h-9 cursor-pointer items-center justify-center rounded-full outline-focus-ring transition focus-visible:outline-2", upright ? "w-9" : "flex-1", isSelected ? "pill-glass text-primary" : "text-fg-quaternary hover:text-primary")}>
                    <Icon className="size-4.5" aria-hidden="true" />
                </ToggleButton>
            ))}
        </ToggleButtonGroup>
    );
}
