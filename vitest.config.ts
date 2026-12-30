import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        alias: {
            "@": `${import.meta.dirname}/src`,
            "server-only": `${import.meta.dirname}/tests/empty.ts`,
        },
    },
    test: {
        // The files share one database server.
        fileParallelism: false,
        testTimeout: 20_000,
        include: ["tests/**/*.test.ts"],
        env: {
            DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5433/crescent_test",
            APP_URL: "http://localhost:3000",
            AUTH_SECRET: "test-secret-that-is-long-enough-to-pass",
            SETUP_TOKEN: "test-setup-token",
        },
    },
});
