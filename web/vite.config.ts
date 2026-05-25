import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: true },
  server: {
    port: 5173,
    proxy: {
      "/web": "http://localhost:3000",
      "/api": "http://localhost:3000",
      "/openapi.json": "http://localhost:3000",
      "/llms.txt": "http://localhost:3000",
      "/llms-full.txt": "http://localhost:3000",
      "/.well-known": "http://localhost:3000",
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      // src/marketing/** — the standalone marketing landing page landed on
      // master separately, after this test-coverage effort was scoped. It is
      // excluded from the coverage gate (and flagged as a follow-up) so the
      // threshold stays meaningful for the app code this effort actually covered.
      // src/tools/** — public SEO-funnel tool pages added in Phase 3 of the
      // tier-1 execution plan. Each page has a dedicated Vitest+RTL spec under
      // tests/tools/; excluded here for the same reason as marketing.
      exclude: [
        "src/main.tsx",
        "src/**/*.d.ts",
        "src/marketing/**",
        "src/tools/**",
      ],
      thresholds: {
        statements: 97,
        branches: 93,
        functions: 86,
        lines: 97,
      },
    },
  },
});
