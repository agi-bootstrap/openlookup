/**
 * LLM judge calibration suite (opt-in, non-deterministic).
 *
 * Runs both judges (coherence, doc-accuracy) over the hand-authored gold sets
 * and computes Cohen's Kappa against the ground-truth labels. Asserts Kappa ≥ 0.6.
 *
 * Auto-skips when ANTHROPIC_API_KEY is not set.
 */

import { it, expect } from "bun:test";
import { llmDescribe, rubricText, judge } from "../helpers/llm-judge";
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

// ---------------------------------------------------------------------------
// Rubrics (same as main suites for calibration consistency)
// ---------------------------------------------------------------------------

const COHERENCE_RUBRIC = rubricText(`
1. INTERNAL CONSISTENCY: The response is internally consistent.
   - If success is true, the data object must be present and non-empty.
   - If success is false, the error object must be present with message, code, and type.
   - fraud_score and risk_level must agree: HIGH risk requires fraud_score >= 60; LOW risk
     requires fraud_score <= 30; MEDIUM is between 30 and 70.
   - primary_action must match risk_level: APPROVE for LOW, REVIEW for MEDIUM, BLOCK for HIGH.

2. SEMANTIC APPROPRIATENESS: The response is appropriate for the input.
   - A format-invalid input must return success:false with code VALIDATION_FAILED.
   - Missing Authorization header must return success:false with code UNAUTHORIZED.

3. USER_MESSAGE ALIGNMENT: recommendations.user_message must not contradict
   recommendations.primary_action. If primary_action is BLOCK, user_message must
   not say the input "appears valid" or "safe".

4. CLASSIFICATION SIGNALS: classification fields must align with risk signals.
   - is_disposable:true must NOT result in APPROVE without explicit explanation.
   - is_role_based:true must raise risk at least to MEDIUM.
   - PRIVATE_NETWORK service_type must only appear for RFC1918/loopback/link-local IPs.

Score FAIL if any of the above is violated, even partially.
`);

const DOC_ACCURACY_RUBRIC = rubricText(`
You are comparing an API documentation excerpt against an actual observed request+response.

Judge whether the documentation ACCURATELY describes the observed behavior.

1. STATUS CODE ACCURACY: If the doc says a certain condition produces a given HTTP status
   code, verify the observed response status matches. Mismatch → FAIL.

2. ENVELOPE SHAPE: If the doc specifies the response envelope shape (fields like data,
   insights, classification, metadata, recommendations, risk_assessment), verify those
   top-level fields are present in the observed response. Missing documented fields → FAIL.

3. ERROR FORMAT: If the doc says errors include {message, code, type}, verify all three
   are present in error responses. Missing field → FAIL.

4. SPECIFIC CLAIMS: If the doc makes a specific claim (e.g. "data_sources includes
   heuristic-only", "PRIVATE_NETWORK for private IPs"), verify that claim holds in the
   observed response. Unverifiable claim → FAIL per leniency rules.

5. EXTRA UNDOCUMENTED FIELDS: Presence of extra fields NOT in the doc is acceptable.
   Only fail if DOCUMENTED fields are absent or DOCUMENTED behavior contradicts observation.

Score PASS only if ALL claims in the doc that are observable in the response are verified.
`);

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
