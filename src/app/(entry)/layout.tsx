import type { ReactNode } from "react";
import Image from "next/image";
import ring from "@/brand/ring.webp";
import { CrescentLogo } from "@/components/app/logo";
import { SourceLink } from "@/components/app/source-link";

export default function EntryLayout({ children }: { children: ReactNode }) {
    return (
        <div className="grid min-h-dvh lg:grid-cols-2">
            <main className="flex flex-col px-6 py-8 sm:px-10">
                <CrescentLogo className="h-8 self-start" />
                <div className="mx-auto my-auto w-full max-w-100 py-12">{children}</div>
                <SourceLink />
            </main>
            <div className="relative hidden bg-black lg:block">
                <Image src={ring} alt="" fill unoptimized preload className="object-cover object-[38%_50%]" />
            </div>
        </div>
    );
}
