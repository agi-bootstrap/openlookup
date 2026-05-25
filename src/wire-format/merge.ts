import type { ValidatorOutput } from "../lib/handler";
import type { ShapeOutput } from "./types";

/**
 * Merge a shape builder's envelope blocks onto native validator output.
 *
 * Shallow per-block: native keys and envelope keys coexist; on a duplicate key
 * the envelope value wins (spread last) — the goal is the documented envelope.
 * metadata_extra is only set on the result when at least one side has it, so an
 * empty shape output stays a true no-op.
 */
export function mergeShape(
  native: ValidatorOutput,
  shape: ShapeOutput,
): ValidatorOutput {
  const merged: ValidatorOutput = {
    ...native,
    insights: { ...native.insights, ...(shape.insights ?? {}) },
    classification: { ...native.classification, ...(shape.classification ?? {}) },
    recommendations: {
      ...native.recommendations,
      business_rules: {
        ...native.recommendations.business_rules,
        ...(shape.business_rules ?? {}),
      },
    },
  };
  if (native.metadata_extra || shape.metadata_extra) {
    merged.metadata_extra = {
      ...(native.metadata_extra ?? {}),
      ...(shape.metadata_extra ?? {}),
    };
  }
  return merged;
}
