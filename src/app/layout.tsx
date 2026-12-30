import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/app/toast";
import { SettingsProblems } from "@/components/app/settings-problems";
import { findAppUrl, settingsProblems } from "@/lib/env";
import { RouteProvider } from "@/providers/router-provider";
import { Theme } from "@/providers/theme";
import "@/styles/globals.css";
import { cx } from "@/utils/cx";

const instrument = Instrument_Sans({ subsets: ["latin"], display: "swap", variable: "--font-instrument" });

export const viewport: Viewport = {
    themeColor: [{ media: "(prefers-color-scheme: light)", color: "#e4e4e9" }, { media: "(prefers-color-scheme: dark)", color: "#121214" }],
};

export const metadata: Metadata = {
    metadataBase: findAppUrl(),
    title: { default: "Crescent OS", template: "%s | Crescent OS" },
    description: "People, attendance and leave",
    robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
    // A Docker image is built without settings, so there is nothing to check until it runs.
    const problems = process.env.NEXT_PHASE === "phase-production-build" ? [] : settingsProblems();
    return (
        <html lang="en" suppressHydrationWarning>
            <body className={cx(instrument.variable, "canvas antialiased")}>
                <RouteProvider><Theme>{problems.length ? <SettingsProblems problems={problems} vercel={Boolean(process.env.VERCEL)} /> : <ToastProvider>{children}</ToastProvider>}</Theme></RouteProvider>
            </body>
        </html>
    );
}
