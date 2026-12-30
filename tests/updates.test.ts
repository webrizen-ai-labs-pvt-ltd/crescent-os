import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "@/db/migrate";
import journal from "../drizzle/meta/_journal.json";

// Every version ever released has to be able to update to this one, with the company's data in it.
const base = new URL(process.env.DATABASE_URL!);
const name = "crescent_updates_test";
const url = Object.assign(new URL(base), { pathname: `/${name}` }).toString();
const quiet = { max: 1, onnotice: () => {} };
const folders: string[] = [];

const inDatabase = async <T>(address: string, run: (sql: postgres.Sql) => Promise<T>) => {
    const sql = postgres(address, quiet);
    try {
        return await run(sql);
    } finally {
        await sql.end();
    }
};

/** The migrations as they were when `count` of them existed. `broken` adds one that fails halfway. */
async function released(count: number, broken?: string) {
    const folder = await mkdtemp(join(tmpdir(), "crescent-"));
    folders.push(folder);
    await cp("drizzle", folder, { recursive: true });
    const entries = journal.entries.slice(0, count);
    if (broken) {
        entries.push({ ...entries.at(-1)!, idx: count, when: entries.at(-1)!.when + 1, tag: "broken" });
        await writeFile(join(folder, "broken.sql"), broken);
    }
    await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
    return folder;
}

const install = async (folder: string) => inDatabase(url, (sql) => migrate(drizzle(sql), { migrationsFolder: folder }));

const fill = () => inDatabase(url, async (sql) => {
    await sql`insert into company (name, timezone) values ('Old Ltd', 'Asia/Kolkata')`;
    const [{ id }] = await sql`insert into employees (first_name, last_name, email, job_title, start_date) values ('Asha', 'Rao', 'asha@x.test', 'Engineer', '2026-01-05') returning id`;
    await sql`insert into time_entries (employee_id, started_at, ended_at) values (${id}, '2026-01-05T04:00Z', '2026-01-05T12:00Z')`;
    const [type] = await sql`insert into leave_types (name, days_per_year) values ('Annual', 20) returning id`;
    await sql`insert into leave_requests (employee_id, type_id, start_date, end_date, days, status) values (${id}, ${type.id}, '2026-02-02', '2026-02-03', 2, 'approved')`;
});

const contents = () => inDatabase(url, async (sql) => ({
    company: (await sql`select name, timezone, work_days, hours_per_day::float as hours from company`)[0],
    person: (await sql`select first_name, email, status from employees`)[0],
    worked: (await sql`select extract(epoch from ended_at - started_at)::int as seconds from time_entries`)[0],
    leave: (await sql`select days::float as days, status from leave_requests`)[0],
}));

beforeEach(() => inDatabase(base.toString(), async (sql) => {
    await sql.unsafe(`drop database if exists ${name} with (force)`);
    await sql.unsafe(`create database ${name}`);
}));
afterAll(async () => {
    await inDatabase(base.toString(), (sql) => sql.unsafe(`drop database if exists ${name} with (force)`));
    await Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true })));
});

describe("updates", () => {
    it.each(journal.entries.slice(0, -1).map(({ tag }, index) => [tag, index + 1] as const))("keeps everything when updating from %s", async (_, count) => {
        await install(await released(count));
        await fill();
        const before = await contents();
        await runMigrations(url);
        expect(await contents()).toEqual(before);
        await inDatabase(url, async (sql) => {
            // The new parts work on the old data.
            await sql`insert into tasks (employee_id, title, due_date) select id, 'New', '2026-03-01' from employees`;
            await sql`insert into meetings (title, organiser_id, audience, start_date, time, minutes, repeats) select 'Review', id, 'team', '2026-03-01', '16:00', 30, 'weekly' from employees`;
        });
    });

    it("changes nothing when an update fails halfway, and can try again", async () => {
        const count = journal.entries.length - 1;
        await install(await released(count));
        await fill();
        const before = await contents();
        const bad = await released(count, "alter table employees drop column email;\n--> statement-breakpoint\nselect * from table_that_is_not_there;");
        await expect(install(bad)).rejects.toThrow();
        expect(await contents()).toEqual(before);
        await runMigrations(url);
        expect(await contents()).toEqual(before);
    });

    it("lets several starting servers update at the same time", async () => {
        await Promise.all(Array.from({ length: 5 }, () => runMigrations(url)));
        await fill();
        const applied = await inDatabase(url, (sql) => sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
        expect(applied[0].n).toBe(journal.entries.length);
    });

    it("has a file for every step", async () => {
        for (const { tag } of journal.entries) expect((await readFile(`drizzle/${tag}.sql`, "utf8")).length).toBeGreaterThan(0);
    });
});
