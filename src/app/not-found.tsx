import { Button } from "@/components/base/buttons/button";

export default function NotFound() {
    return (
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
            <h1 className="text-display-md font-semibold text-primary">This page isn't available</h1>
            <p className="text-md text-tertiary">It may have moved, or your role may not include it.</p>
            <Button href="/" size="lg">Go home</Button>
        </main>
    );
}
