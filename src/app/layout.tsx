import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Inter } from "next/font/google";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/app/toast";
import { findAppUrl } from "@/lib/env";
import { RouteProvider } from "@/providers/router-provider";
import { Theme } from "@/providers/theme";
import "@/styles/globals.css";
import { cx } from "@/utils/cx";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const instrument = Instrument_Sans({ subsets: ["latin"], display: "swap", variable: "--font-instrument" });

export const viewport: Viewport = {
    themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" }],
};

export const metadata: Metadata = {
    metadataBase: findAppUrl(),
    title: { default: "Crescent OS", template: "%s | Crescent OS" },
    description: "People, attendance and leave",
    robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body className={cx(inter.variable, instrument.variable, "bg-primary antialiased")}>
                <RouteProvider><Theme><ToastProvider>{children}</ToastProvider></Theme></RouteProvider>
            </body>
        </html>
    );
}
