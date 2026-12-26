"use client";

import type { PropsWithChildren } from "react";
import { Menu02, X as CloseIcon } from "@untitledui/icons";
import { Button as AriaButton, Dialog as AriaDialog, DialogTrigger as AriaDialogTrigger, Modal as AriaModal, ModalOverlay as AriaModalOverlay } from "react-aria-components";
import { CrescentLogo } from "@/components/app/logo";
import { cx } from "@/utils/cx";

export const MobileNavigationHeader = ({ children }: PropsWithChildren) => (
    <AriaDialogTrigger>
        <header className="relative z-10 flex items-center justify-between px-4 pt-3 lg:hidden">
            <div className="flex h-14 w-full items-center justify-between rounded-full pane pr-1.5 pl-5 backdrop-blur-xl">
                <CrescentLogo />
                <AriaButton aria-label="Expand navigation menu" className="flex size-11 cursor-pointer items-center justify-center rounded-full pill-glass text-fg-secondary outline-focus-ring focus-visible:outline-2">
                    <Menu02 className="size-5" />
                </AriaButton>
            </div>
        </header>
        <AriaModalOverlay
            isDismissable
            className={({ isEntering, isExiting }) =>
                cx("fixed inset-0 z-40 bg-[#3a3a46]/35 backdrop-blur-md lg:hidden dark:bg-black/60", isEntering && "duration-300 ease-out animate-in fade-in", isExiting && "duration-200 ease-in animate-out fade-out")
            }
        >
            {({ state }) => (
                <>
                    <AriaButton aria-label="Close navigation menu" onPress={() => state.close()} className="fixed top-4 right-4 flex size-11 cursor-pointer items-center justify-center rounded-full pill-glass text-fg-secondary outline-focus-ring focus-visible:outline-2">
                        <CloseIcon className="size-5" />
                    </AriaButton>
                    <AriaModal className="h-dvh w-[calc(100%-4.5rem)] max-w-76 p-3">
                        <AriaDialog aria-label="Menu" className="h-full rounded-[1.75rem] bg-[#ececf0] outline-hidden dark:bg-[#17171a]">{children}</AriaDialog>
                    </AriaModal>
                </>
            )}
        </AriaModalOverlay>
    </AriaDialogTrigger>
);
