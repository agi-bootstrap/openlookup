// Bun test preload — runs BEFORE any test file's imports.
//
// We set DB_PATH to ":memory:" here (not inside individual test files) because
// ES module imports are hoisted: a `process.env.DB_PATH = ":memory:"` at the
// top of a test file actually executes AFTER `import { getDb } from "../lib/db"`
// has already triggered the singleton DB open against the on-disk default.
// Loading this file via bunfig.toml's [test].preload guarantees the mutation
// happens before any module evaluation.

// --- env-integrity guard ---------------------------------------------------
// A missing dependency otherwise cascades into dozens of opaque "Unhandled
// error between tests" lines. Fail once, loudly, with the fix. We check the
// node_modules directory directly — bare-specifier resolution gives false
// negatives for packages that only expose subpath exports (e.g. the MCP SDK).
{
  const { existsSync } = require("node:fs");
  const { join } = require("node:path");
  const nodeModules = join(import.meta.dir, "..", "node_modules");
  const REQUIRED_DEPS = [
    "bcryptjs", "hono", "zod", "libphonenumber-js",
    "ipaddr.js", "maxmind", "@modelcontextprotocol/sdk",
  ];
  for (const dep of REQUIRED_DEPS) {
    if (!existsSync(join(nodeModules, dep))) {
      console.error(
        `\n[test setup] Missing dependency '${dep}'. Run \`bun install\` before testing.\n`,
      );
      process.exit(1);
    }
  }
}
// ---------------------------------------------------------------------------

process.env.DB_PATH = ":memory:";

// Vendor API keys must never reach the test process: the whole suite runs
// against NullVendorAdapter with zero live vendor calls. `bun test` auto-loads
// .env, so a developer's real keys are stripped here before any module loads.
for (const k of [
  "IPQS_API_KEY",
  "SERPER_API_KEY",
  "HLR_LOOKUPS_API_KEY",
  "HLR_LOOKUPS_API_SECRET",
  "DOMDETAILER_API_KEY",
  "REALVALIDATION_API_KEY",
]) {
  delete process.env[k];
}

import type { Database } from "bun:sqlite";
import { __setDbForTests } from "../src/lib/db";

/** Point the db singleton at an in-memory Database for isolated tests. */
export function setDbForTests(db: Database): void {
  __setDbForTests(db);
}

/** Clear the test override so subsequent tests use the normal singleton. */
export function resetDbForTests(): void {
  __setDbForTests(null);
}

// --- rate-limit isolation --------------------------------------------------
// Rate-limit buckets are module-global singletons. Without a per-test reset
// they accumulate across every file in a `bun test` run — the shared "unknown"
// IP bucket then 429s unrelated tests. Register a global beforeEach to reset
// them. This file is ALSO --preload'd by the non-test MCP stdio subprocess
// (see tests/mcp/bin-stdio.test.ts), where `bun:test` APIs are unavailable —
// so the registration is guarded and becomes a no-op outside the test runner.
import { __resetRateLimitBucketsForTests } from "../src/middleware/rateLimit";

try {
  const { beforeEach } = await import("bun:test");
  beforeEach(() => {
    __resetRateLimitBucketsForTests();
  });
} catch {
  // Not running under `bun test` (e.g. the MCP stdio subprocess) — no hook.
}
