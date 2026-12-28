import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["tests/**/*.test.ts"],
        // API tests start a server and wait for a background job.
        testTimeout: 30_000,
        hookTimeout: 60_000,
    },
});
