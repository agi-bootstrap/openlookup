// Envelope assertion + snapshot-stability helpers.
import { expect } from "bun:test";

/** Envelope fields that vary run-to-run and must be masked before snapshotting. */
const VOLATILE = new Set(["id", "timestamp", "processing_time_ms", "cached_at"]);

/**
 * Deep-clone `value`, replacing volatile fields (request id, timestamps,
 * processing time) with stable `<field>` placeholders so characterization
 * snapshots stay deterministic.
 */
export function maskVolatile<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (key, val) => (VOLATILE.has(key) ? `<${key}>` : val)),
  );
}

/**
 * Assert the canonical success-envelope shape. Use as a baseline check in
 * integration tests; pair it with exact field assertions for real coverage.
 */
export function expectEnvelopeShape(body: any): void {
  expect(body.success).toBe(true);
  expect(body.data.request.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(typeof body.data.request.type).toBe("string");
  expect(body.data.insights).toBeDefined();
  expect(body.data.classification).toBeDefined();
  expect(body.data.metadata).toBeDefined();
  expect(body.data.recommendations.primary_action).toBeDefined();
  expect(body.data.risk_assessment.risk_level).toBeDefined();
}
