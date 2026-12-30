import { CrescentLogo } from "./logo";

/** Shown instead of the app while a setting is missing. Names settings, never their values. */
export const SettingsProblems = ({ problems, vercel }: { problems: string[]; vercel: boolean }) => (
    <main className="mx-auto flex min-h-dvh w-full max-w-160 flex-col justify-center gap-8 p-6">
        <CrescentLogo className="h-7 self-start text-primary" />
        <div>
            <h1 className="text-display-sm font-semibold tracking-tight text-primary">Almost there</h1>
            <p className="mt-2 text-md text-tertiary">Crescent OS is installed, but it can't start yet.</p>
        </div>
        <ul className="flex flex-col gap-3">
            {problems.map((problem) => <li key={problem} className="rounded-2xl well px-5 py-4 text-md text-primary">{problem}</li>)}
        </ul>
        <p className="text-md text-secondary">{vercel ? "Fix these in your project on vercel.com. Then open Deployments, choose the menu on the newest one and select Redeploy." : "Fix these in your .env file, then restart."}</p>
    </main>
);
