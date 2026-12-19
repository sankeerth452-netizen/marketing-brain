import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve("src") } },
  // One test file at a time: they share the test database and reset it.
  test: { environment: "node", fileParallelism: false, setupFiles: ["tests/setup.ts"] },
});
