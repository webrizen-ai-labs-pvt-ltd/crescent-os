export async function register() {
    if (process.env.NEXT_RUNTIME !== "nodejs") return;
    const { settingsProblems } = await import("./lib/env");
    const problems = settingsProblems();
    if (problems.length && process.env.VERCEL) return; // the app shows them instead, see app/layout.tsx
    if (problems.length) throw new Error(`Crescent OS can't start:\n- ${problems.join("\n- ")}\nSee .env.example.`);
    if (process.env.VERCEL) return; // scripts/vercel-build.mjs already updated the database
    const [{ runMigrations }, { databaseUrl }] = await Promise.all([import("./db/migrate"), import("./db/url")]);
    await runMigrations(databaseUrl()!);
}
