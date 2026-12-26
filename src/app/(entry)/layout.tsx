import type { ReactNode } from "react";
import Image from "next/image";
import ring from "@/brand/ring.webp";
import { CrescentLogo } from "@/components/app/logo";
import { SourceLink } from "@/components/app/source-link";

/** A sheet of glass in front of the ring. */
export default function EntryLayout({ children }: { children: ReactNode }) {
    return (
        <div className="relative isolate flex min-h-dvh items-center p-4 sm:p-8 lg:p-12">
            <div className="fixed inset-0 -z-1 bg-black"><Image src={ring} alt="" fill unoptimized preload className="object-cover object-[62%_50%]" /></div>
            <main className="flex w-full max-w-120 flex-col rounded-[2.25rem] bg-linear-to-br from-white/93 to-[#e6e6ec]/82 p-7 shadow-[inset_0_0_0_1px_rgb(255_255_255/.85),0_50px_90px_-30px_#000] backdrop-blur-2xl max-sm:mx-auto sm:min-h-150 sm:p-11 dark:from-[#26262b]/88 dark:to-[#101013]/82 dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.16),0_50px_90px_-30px_#000]">
                <CrescentLogo className="h-7 self-start" />
                <div className="my-auto w-full py-10">{children}</div>
                <SourceLink />
            </main>
        </div>
    );
}
