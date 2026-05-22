// Bun test preload — runs BEFORE any test file's imports.
//
// We set DB_PATH to ":memory:" here (not inside individual test files) because
// ES module imports are hoisted: a `process.env.DB_PATH = ":memory:"` at the
// top of a test file actually executes AFTER `import { getDb } from "../lib/db"`
// has already triggered the singleton DB open against the on-disk default.
// Loading this file via bunfig.toml's [test].preload guarantees the mutation
// happens before any module evaluation.
process.env.DB_PATH = ":memory:";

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
