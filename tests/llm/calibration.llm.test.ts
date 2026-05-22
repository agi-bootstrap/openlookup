/**
 * LLM judge calibration suite (opt-in, non-deterministic).
 *
 * Runs both judges (coherence, doc-accuracy) over the hand-authored gold sets
 * and computes Cohen's Kappa against the ground-truth labels. Asserts Kappa ≥ 0.6.
 *
 * Auto-skips when ANTHROPIC_API_KEY is not set.
 */

import { it, expect } from "bun:test";
import {
  llmDescribe,
  judge,
  COHERENCE_RUBRIC,
  DOC_ACCURACY_RUBRIC,
} from "../helpers/llm-judge";
import coherenceCases from "./gold/coherence-cases.json";
import docCases from "./gold/doc-cases.json";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface GoldCoherenceCase {
  id: string;
  note: string;
  input: unknown;
  response: unknown;
  expectedVerdict: "pass" | "fail";
}

interface GoldDocCase {
  id: string;
  note: string;
  docExcerpt: string;
  request: unknown;
  response: unknown;
  expectedVerdict: "pass" | "fail";
}

// Rubrics: COHERENCE_RUBRIC and DOC_ACCURACY_RUBRIC are imported from
// tests/helpers/llm-judge.ts — the same constants the coherence and
// doc-accuracy suites use. Calibration MUST measure the exact production
// judge, so the rubrics are never re-inlined here.

// ---------------------------------------------------------------------------
// Cohen's Kappa computation
// ---------------------------------------------------------------------------

/**
 * Cohen's Kappa for binary classification (pass=1, fail=0).
 * Returns a value in [-1, 1]; 0.6 is a reasonable lower bound for good agreement.
 */
function cohensKappa(
  predictions: Array<"pass" | "fail">,
  labels: Array<"pass" | "fail">,
): number {
  if (predictions.length !== labels.length || predictions.length === 0) {
    throw new Error("predictions and labels must be non-empty and same length");
  }
  const n = predictions.length;

  // Confusion matrix
  let tp = 0; // both pass
  let tn = 0; // both fail
  let fp = 0; // predicted pass, label fail
  let fn_ = 0; // predicted fail, label pass

  for (let i = 0; i < n; i++) {
    const pred = predictions[i]!;
    const label = labels[i]!;
    if (pred === "pass" && label === "pass") tp++;
    else if (pred === "fail" && label === "fail") tn++;
    else if (pred === "pass" && label === "fail") fp++;
    else fn_++;
  }

  const po = (tp + tn) / n; // observed agreement

  // Expected agreement
  const predPass = (tp + fp) / n;
  const labelPass = (tp + fn_) / n;
  const predFail = (tn + fn_) / n;
  const labelFail = (tn + fp) / n;
  const pe = predPass * labelPass + predFail * labelFail;

  if (pe === 1) {
    // Degenerate case — all predictions same class → Kappa undefined → treat as 0
    return 0;
  }

  return (po - pe) / (1 - pe);
}

// ---------------------------------------------------------------------------
// Calibration helpers
// ---------------------------------------------------------------------------

async function judgeCoherenceCase(c: GoldCoherenceCase): Promise<"pass" | "fail"> {
  const candidate = JSON.stringify(
    { input: c.input, response: c.response },
    null,
    2,
  );
  const v = await judge(COHERENCE_RUBRIC, candidate);
  return v.verdict;
}

async function judgeDocCase(c: GoldDocCase): Promise<"pass" | "fail"> {
  const candidate = JSON.stringify(
    {
      documentationExcerpt: c.docExcerpt,
      observedRequest: c.request,
      observedResponseBody: c.response,
    },
    null,
    2,
  );
  const v = await judge(DOC_ACCURACY_RUBRIC, candidate);
  return v.verdict;
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

llmDescribe("LLM Judge Calibration — Cohen's Kappa against gold sets", () => {
  it("coherence judge kappa ≥ 0.6 on gold coherence cases", async () => {
    const goldCases = coherenceCases as GoldCoherenceCase[];
    const labels = goldCases.map((c) => c.expectedVerdict);
    const predictions: Array<"pass" | "fail"> = [];

    for (const c of goldCases) {
      const verdict = await judgeCoherenceCase(c);
      predictions.push(verdict);
      console.info(`[cal-coherence] ${c.id}: predicted=${verdict}, expected=${c.expectedVerdict}`);
    }

    const kappa = cohensKappa(predictions, labels);
    const matches = predictions.filter((p, i) => p === labels[i]).length;

    console.info(
      `[cal-coherence] Accuracy: ${matches}/${goldCases.length} = ${((matches / goldCases.length) * 100).toFixed(1)}%`,
    );
    console.info(`[cal-coherence] Cohen's Kappa: ${kappa.toFixed(3)}`);

    expect(
      kappa,
      `Coherence judge Kappa=${kappa.toFixed(3)} is below 0.6. ` +
        `Accuracy=${matches}/${goldCases.length}. ` +
        `The coherence rubric needs refinement — review misclassified cases above.`,
    ).toBeGreaterThanOrEqual(0.6);
  });

  it("doc-accuracy judge kappa ≥ 0.6 on gold doc cases", async () => {
    const goldCases = docCases as GoldDocCase[];
    const labels = goldCases.map((c) => c.expectedVerdict);
    const predictions: Array<"pass" | "fail"> = [];

    for (const c of goldCases) {
      const verdict = await judgeDocCase(c);
      predictions.push(verdict);
      console.info(`[cal-doc] ${c.id}: predicted=${verdict}, expected=${c.expectedVerdict}`);
    }

    const kappa = cohensKappa(predictions, labels);
    const matches = predictions.filter((p, i) => p === labels[i]).length;

    console.info(
      `[cal-doc] Accuracy: ${matches}/${goldCases.length} = ${((matches / goldCases.length) * 100).toFixed(1)}%`,
    );
    console.info(`[cal-doc] Cohen's Kappa: ${kappa.toFixed(3)}`);

    expect(
      kappa,
      `Doc-accuracy judge Kappa=${kappa.toFixed(3)} is below 0.6. ` +
        `Accuracy=${matches}/${goldCases.length}. ` +
        `The doc-accuracy rubric needs refinement — review misclassified cases above.`,
    ).toBeGreaterThanOrEqual(0.6);
  });
});
