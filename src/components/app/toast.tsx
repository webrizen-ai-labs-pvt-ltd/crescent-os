"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { CheckCircle } from "@untitledui/icons";

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
    const [toast, setToast] = useState<{ message: string; id: number }>();
    const show = useCallback((message: string) => setToast({ message, id: Date.now() }), []);
    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(undefined), 5000);
        return () => clearTimeout(timer);
    }, [toast]);
    return (
        <ToastContext.Provider value={show}>
            {children}
            <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-100 flex justify-center">
                {toast && (
                    <p key={toast.id} className="flex items-center gap-2 rounded-lg bg-brand-solid px-4 py-3 text-sm font-semibold text-primary_on-brand shadow-lg duration-200 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
                        <CheckCircle className="size-5 shrink-0" aria-hidden="true" />
                        {toast.message}
                    </p>
                )}
            </div>
        </ToastContext.Provider>
    );
}
