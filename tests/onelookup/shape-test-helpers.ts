import { expect } from "bun:test";
import { flattenPaths } from "../../scripts/build-onelookup-fixture";
import { NullVendorAdapter, type VendorAdapter } from "../../src/onelookup/vendor";
import type { OneLookupShapeOutput } from "../../src/onelookup/types";
import fixture from "../fixtures/onelookup-shapes.json";

const FIXTURE = fixture as Record<string, string[]>;

/**
 * The fixture paths a *shape builder* is responsible for emitting. The bare
 * envelope structure (metadata.*, risk_assessment.*, request.*, primary_action,
 * etc.) is supplied by the handler/native validator, not the builder — only
 * insights.*, classification.*, recommendations.business_rules.*, and
 * metadata.lookup_source belong to the builder.
 */
export function builderOwnedPaths(endpoint: string): string[] {
  const paths = FIXTURE[endpoint];
  if (!paths) throw new Error(`no parity fixture entry for "${endpoint}"`);
  return paths.filter(
    (p) =>
      /^insights\./.test(p) ||
      /^classification\./.test(p) ||
      /^recommendations\.business_rules\./.test(p) ||
      p === "metadata.lookup_source",
  );
}

/**
 * Assert a builder's output covers every 1Lookup field path it owns for the
 * endpoint. This is the per-builder mirror of the integration parity test —
 * it lets a builder be verified before it is registered (Phase C).
 */
export function expectCoversFixture(
  endpoint: string,
  out: OneLookupShapeOutput,
): void {
  const reconstructed = {
    insights: out.insights ?? {},
    classification: out.classification ?? {},
    recommendations: { business_rules: out.business_rules ?? {} },
    metadata: out.metadata_extra ?? {},
  };
  const actual = flattenPaths(reconstructed);
  const missing = builderOwnedPaths(endpoint).filter((p) => !actual.has(p));
  expect(missing, `${endpoint}: builder is missing 1Lookup field paths`).toEqual(
    [],
  );
}

/**
 * A VendorAdapter with selected methods overridden — the rest return null.
 * Object.assign onto a NullVendorAdapter instance keeps the result a fully
 * typed VendorAdapter (the prototype supplies the other 11 methods).
 */
export function stubVendor(overrides: Partial<VendorAdapter>): VendorAdapter {
  return Object.assign(new NullVendorAdapter(), overrides);
}
