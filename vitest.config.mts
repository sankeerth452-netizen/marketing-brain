import { defineConfig } from "vitest/config";
import path from "node:path";
import { TEST_WORKERS } from "./tests/databases";

export default defineConfig({
  resolve: { alias: { "@": path.resolve("src") } },
  // Each worker resets its own test database, so files can run side by side.
  test: { environment: "node", maxWorkers: TEST_WORKERS, setupFiles: ["tests/setup.ts"] },
});
