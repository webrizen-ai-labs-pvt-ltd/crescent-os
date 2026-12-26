"use client";

import { useEffect, useState } from "react";
import { NativeSelect } from "@/components/base/select/select-native";

const zones = [...new Set(["UTC", ...Intl.supportedValuesOf("timeZone")])];

/** Starts on the browser's own time zone unless one is already saved. */
export function TimezoneSelect({ saved }: { saved?: string }) {
    const [zone, setZone] = useState(saved ?? "UTC");
    useEffect(() => {
        const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!saved && zones.includes(local)) setZone(local);
    }, [saved]);
    return <NativeSelect label="Time zone" name="timezone" value={zone} onChange={(event) => setZone(event.target.value)}
        options={zones.map((value) => ({ value, label: value.replaceAll("_", " ") }))} />;
}
