"use client";

import { createContext, type ReactNode, startTransition, useActionState, useContext, useRef, useState } from "react";
import { Dialog, DialogTrigger, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Button, type ButtonProps } from "@/components/base/buttons/button";
import type { FormState } from "@/lib/form";
import { cx } from "@/utils/cx";
import { useToast } from "./toast";

export type Action = (state: FormState, form: FormData) => Promise<FormState>;
type Look = Pick<ButtonProps, "color" | "size" | "iconLeading" | "className">;

const Pending = createContext(false);

/** Shows errors in place and success as a toast. Keeps what was typed when something is wrong. */
export function ActionForm({ action, children, className, onDone, resetOnDone }: {
    action: Action; children: ReactNode; className?: string; onDone?: () => void; resetOnDone?: boolean;
}) {
    const toast = useToast();
    const form = useRef<HTMLFormElement>(null);
    // Runs as soon as the server replies, not in an effect: a successful action often removes this very form from the page.
    const [state, dispatch, pending] = useActionState(async (previous: FormState, data: FormData) => {
        const result = await action(previous, data);
        if (result?.ok) {
            toast(result.ok);
            if (resetOnDone) form.current?.reset();
            onDone?.();
        }
        return result ?? {};
    }, {});
    return (
        <Pending.Provider value={pending}>
            <form
                ref={form}
                className={className}
                onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    startTransition(() => dispatch(data));
                }}
            >
                {children}
                {state.error && <p role="alert" className="text-sm font-medium text-error-primary">{state.error}</p>}
            </form>
        </Pending.Provider>
    );
}

export function SubmitButton({ children, ...props }: Look & { children: ReactNode }) {
    const pending = useContext(Pending);
    return <Button size="sm" {...props} type="submit" isLoading={pending} showTextWhileLoading>{children}</Button>;
}

/** A single button that runs an action, for things that need no confirmation. */
export function ActionButton({ action, fields = {}, children, className, ...look }: Look & { action: Action; fields?: Record<string, string>; children: ReactNode }) {
    return (
        <ActionForm action={action} className={cx("flex flex-col gap-1.5", className)}>
            {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
            <SubmitButton {...look}>{children}</SubmitButton>
        </ActionForm>
    );
}

/** A button that opens a form in a modal and closes it once saved. */
export function FormModal({ trigger, title, description, action, submit, danger, children, ...look }: Look & {
    trigger: ReactNode; title: string; description?: string; action: Action; submit: string; danger?: boolean; children?: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <DialogTrigger isOpen={open} onOpenChange={setOpen}>
            <Button size="sm" {...look}>{trigger}</Button>
            <ModalOverlay isDismissable>
                <Modal className="max-w-120">
                    <Dialog aria-label={title}>
                        <ActionForm action={action} onDone={() => setOpen(false)} className="flex flex-col gap-5 p-6 sm:p-7">
                            <div>
                                <h2 className="text-xl font-semibold tracking-tight text-primary">{title}</h2>
                                {description && <p className="mt-1 text-sm text-tertiary">{description}</p>}
                            </div>
                            {children}
                            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                                <Button size="md" color="secondary" onPress={() => setOpen(false)}>Go back</Button>
                                <SubmitButton size="md" color={danger ? "primary-destructive" : "primary"}>{submit}</SubmitButton>
                            </div>
                        </ActionForm>
                    </Dialog>
                </Modal>
            </ModalOverlay>
        </DialogTrigger>
    );
}
