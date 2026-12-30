"use client";

import { useEffect, useState } from "react";
import { SearchLg } from "@untitledui/icons";
import { Autocomplete, Button, Input, Menu, MenuItem, SearchField, useFilter } from "react-aria-components";
import { Dialog, DialogTrigger, Modal, ModalOverlay } from "@/components/application/modals/modal";
import type { FoundPerson } from "@/app/(app)/people/search/route";
import { cx } from "@/utils/cx";
import { Face } from "./face";

export type Place = { label: string; href: string; icon: React.FC<{ className?: string }> };

/** Jump to a page or a person. Opens with Ctrl K, or Cmd K on a Mac. */
export function QuickSearch({ places, small }: { places: Place[]; small?: boolean }) {
    const [open, setOpen] = useState(false);
    const [people, setPeople] = useState<FoundPerson[]>([]);
    const { contains } = useFilter({ sensitivity: "base" });
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            // The mobile menu holds a second copy of this button, so only the visible one may answer.
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && window.matchMedia("(min-width: 1024px)").matches) {
                event.preventDefault();
                setOpen(true);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);
    useEffect(() => {
        if (!open) return;
        let stale = false;
        fetch("/people/search").then((r) => (r.ok ? r.json() : [])).then((found) => { if (!stale) setPeople(found); }, () => {});
        return () => { stale = true; };
    }, [open]);
    const row = "flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-primary outline-hidden data-focused:bg-secondary_hover";
    return (
        <DialogTrigger isOpen={open} onOpenChange={setOpen}>
            <Button aria-label="Search people and pages" className={cx("flex shrink-0 cursor-pointer items-center rounded-full well text-sm text-tertiary outline-focus-ring transition hover:text-primary focus-visible:outline-2", small ? "size-11 justify-center" : "h-11 w-full gap-2.5 px-4")}>
                <SearchLg className="size-4.5 shrink-0" aria-hidden="true" />
                {!small && <><span className="flex-1 text-left">Search</span><kbd className="font-sans text-xs max-lg:hidden">Ctrl K</kbd></>}
            </Button>
            <ModalOverlay isDismissable className="sm:items-start sm:[--modal-pt:14vh]">
                <Modal className="max-w-140">
                    <Dialog aria-label="Search people and pages" className="flex flex-col overflow-hidden p-3">
                        <Autocomplete filter={contains}>
                            <SearchField aria-label="Search people and pages" autoFocus className="flex items-center gap-3 px-3 pt-1 pb-3">
                                <SearchLg className="size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                <Input placeholder="Find a person or a page" className="w-full bg-transparent py-2 text-lg text-primary outline-hidden placeholder:text-placeholder" />
                            </SearchField>
                            <div className="rule-fade" />
                            <Menu aria-label="Results" onAction={() => setOpen(false)} className="max-h-96 overflow-y-auto pt-2 outline-hidden" renderEmptyState={() => <p className="px-3 py-8 text-center text-sm text-tertiary">Nothing matches. Try part of a name.</p>}>
                                {[
                                    ...places.map(({ label, href, icon: Icon }) => <MenuItem key={href} id={href} href={href} textValue={label} className={row}><span className="flex size-9 items-center justify-center"><Icon className="size-5 text-fg-secondary" /></span>{label}</MenuItem>),
                                    ...people.map((person) => (
                                        <MenuItem key={person.id} id={person.id} href={`/people/${person.id}`} textValue={`${person.firstName} ${person.lastName} ${person.jobTitle}`} className={row}>
                                            <Face person={person} /><span className="min-w-0"><span className="block truncate">{person.firstName} {person.lastName}</span><span className="block truncate font-normal text-tertiary">{person.jobTitle}</span></span>
                                        </MenuItem>
                                    )),
                                ]}
                            </Menu>
                        </Autocomplete>
                    </Dialog>
                </Modal>
            </ModalOverlay>
        </DialogTrigger>
    );
}
