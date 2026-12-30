// Vercel runs this instead of `npm run build`. It checks the settings, updates the database, then builds.
import { spawnSync } from "node:child_process";
import { runMigrations } from "../src/db/migrate.ts";
import { databaseUrl, directDatabaseUrl } from "../src/db/url.ts";
import { settingsProblems } from "../src/lib/env.ts";

// Previews often share the live database, so an unfinished branch must never change its structure.
if (process.env.VERCEL_ENV === "production") {
    const problems = settingsProblems();
    if (problems.length) {
        // The build goes on, because a page that says what to do helps more than a failed deploy.
        console.warn(`\nCrescent OS isn't ready yet:\n- ${problems.join("\n- ")}\n\nFix this, then redeploy.\n`);
    } else {
        const direct = directDatabaseUrl();
        try {
            await runMigrations(direct ?? databaseUrl(), { lock: Boolean(direct) });
        } catch (error) {
            // Stopping here keeps the version that is live now.
            console.error(`\nThe database couldn't be updated, so nothing was deployed: ${error instanceof Error ? (error.cause?.message ?? error.message) : error}\n`);
            process.exit(1);
        }
        console.log("Database is up to date.");
    }
}

const build = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit" });
process.exit(build.status ?? 1);
