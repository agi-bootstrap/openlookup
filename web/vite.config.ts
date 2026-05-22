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
      exclude: ["src/main.tsx", "src/**/*.d.ts"],
      thresholds: {
        statements: 97,
        branches: 93,
        functions: 86,
        lines: 97,
      },
    },
  },
});
