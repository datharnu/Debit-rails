import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["./vitest.setup.ts"],
    noFileParallelism: true,
    passWithNoTests: true,
    testTimeout: 180_000,
  },
});