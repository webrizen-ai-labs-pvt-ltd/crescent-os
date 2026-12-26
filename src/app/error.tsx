"use client";

import { Button } from "@/components/base/buttons/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
    return (
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
            <h1 className="text-display-md font-semibold text-primary">This page didn't load</h1>
            <p className="text-md text-tertiary">The server hit a problem. Details are in the server log.</p>
            <Button size="lg" onPress={reset}>Try again</Button>
        </main>
    );
}
