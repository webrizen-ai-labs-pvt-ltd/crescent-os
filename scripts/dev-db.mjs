// Runs a real Postgres for local development, no Docker needed.
// Data lives outside the project so cloud-sync folders don't corrupt it.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const databaseDir = process.env.DEV_DB_DIR ?? join(homedir(), ".crescent-os-dev", "pg17");
const port = Number(process.env.DEV_DB_PORT ?? 5433);
const pg = new EmbeddedPostgres({
    databaseDir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-c", "listen_addresses=127.0.0.1"],
    onLog: () => {},
});

if (!existsSync(join(databaseDir, "PG_VERSION"))) await pg.initialise();
await pg.start();
for (const name of ["crescent", "crescent_test"]) {
    try {
        await pg.createDatabase(name);
    } catch (error) {
        if (error?.code !== "42P04") throw error; // already exists
    }
}
console.log(`Postgres ready: postgres://postgres:postgres@localhost:${port}/crescent (Ctrl+C to stop)`);

const stop = async () => {
    await pg.stop();
    process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
