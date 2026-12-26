// Vercel runs this instead of `npm run build`. It checks the settings, updates the database, then builds.
import { spawnSync } from "node:child_process";
import { runMigrations } from "../src/db/migrate.ts";
import { databaseUrl, directDatabaseUrl } from "../src/db/url.ts";
import { settingsProblems } from "../src/lib/env.ts";

// Previews often share the live database, so an unfinished branch must never change its structure.
if (process.env.VERCEL_ENV === "production") {
    const problems = settingsProblems();
    if (problems.length) {
        console.error(`\nCrescent OS isn't ready to deploy:\n- ${problems.join("\n- ")}\n\nAdd settings under Settings > Environment Variables, then redeploy.\n`);
        process.exit(1);
    }
    const direct = directDatabaseUrl();
    await runMigrations(direct ?? databaseUrl(), { lock: Boolean(direct) });
    console.log("Database is up to date.");
}

const build = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit" });
process.exit(build.status ?? 1);
