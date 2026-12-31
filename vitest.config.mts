import { defineConfig } from "vitest/config";

const packageTests = ["src/cli.integration.spec.ts", "src/esm.integration.spec.ts"];

export default defineConfig({
  test: {
    projects: [
      { test: { include: ["src/**/*.spec.ts"], exclude: packageTests } },
      { test: { include: packageTests, globalSetup: ["./src/test/build.ts"] } },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
    },
  },
});
