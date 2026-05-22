import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: "bun run build && bun src/server.ts",
    cwd: "..",
    url: "http://localhost:3000/health",
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DB_PATH: ":memory:", PORT: "3000" },
  },
});
