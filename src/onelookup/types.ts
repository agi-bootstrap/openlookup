import type { ValidatorOutput } from "../lib/handler";
import type { VendorAdapter } from "./vendor";

/**
 * Endpoint-specific 1Lookup-shaped blocks a shape builder contributes. The
 * handler merges these onto the native validator output (see merge.ts).
 */
export interface OneLookupShapeOutput {
  /** 1Lookup `insights` blocks to add (e.g. { hlr_result: {...} }). */
  insights?: Record<string, unknown>;
  /** 1Lookup `classification` keys to add. */
  classification?: Record<string, unknown>;
  /** 1Lookup `recommendations.business_rules` keys to add. */
  business_rules?: Record<string, unknown>;
  /** 1Lookup endpoint-specific `metadata` keys (e.g. lookup_source). */
  metadata_extra?: Record<string, unknown>;
}

/** Context passed to every shape builder. */
export interface ShapeCtx<I = unknown> {
  /** The parsed request body. */
  parsed: I;
  /** The native validator's output (already produced). */
  native: ValidatorOutput;
  /** The vendor data seam. */
  vendor: VendorAdapter;
}

/** A shape builder: given context, produce 1Lookup-shaped blocks to merge. */
export type ShapeBuilder<I = unknown> = (
  ctx: ShapeCtx<I>,
) => Promise<OneLookupShapeOutput> | OneLookupShapeOutput;
