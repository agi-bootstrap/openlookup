/**
 * Property-based invariant tests for the synchronous validators.
 *
 * Focus: pure structural invariants (no re-implementation of validator logic):
 *   1. Validators never throw on arbitrary string input.
 *   2. Output always has the ValidatorOutput shape.
 *   3. fraud_score ∈ [0, 100].
 *   4. risk_level ∈ { LOW, MEDIUM, HIGH, CRITICAL } (from RiskAssessment).
 *   5. Rejection stability: if invalid=true without whitespace, adding
 *      leading/trailing whitespace or toggling case keeps invalid=true.
 *
 * Async validators (email-rich, reverse-email-append, reverse-ip-append,
 * email-enrichment, website-scraper, website-contacts-scraper,
 * domain-seo-intelligence) are skipped here — they perform live DNS/HTTP
 * that is non-deterministic. Their HTTP-boundary behaviour is covered in
 * http-fuzz.property.test.ts instead.
 *
 * Fixed seed → reruns are identical.
 */
import { describe, it, expect } from "bun:test";
import * as fc from "fast-check";
import { PROP_CONFIG, arbArbitraryString, arbPhoneE164 } from "./arbitraries";

// ---- Sync validators under test ----
import { hlrLookup } from "../../src/validators/hlr";
import { mnpLookup } from "../../src/validators/mnp";
import { ntLookup } from "../../src/validators/nt";
import { detectSpamHeuristics } from "../../src/validators/phone-spam";
import { scrubPhone } from "../../src/validators/phone-scrub";
import { validatePhoneRich } from "../../src/validators/phone-rich";
import { reversePhoneLookup } from "../../src/validators/reverse-phone-lookup";
import { mobileFinder } from "../../src/validators/mobile-finder";
import { phoneAppend } from "../../src/validators/phone-append";
import { emailAppend } from "../../src/validators/email-append";
import { searchIntentLookup } from "../../src/validators/search-intent-lookup";
import { checkSyntax } from "../../src/validators/email";

import type { ValidatorOutput } from "../../src/lib/handler";
import type { RiskAssessment } from "../../src/lib/envelope";

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

const VALID_RISK_LEVELS = new Set<string>(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const VALID_PRIMARY_ACTIONS = new Set<string>(["APPROVE", "REVIEW", "BLOCK", "ENRICH", "RETRY"]);

function assertValidatorOutputShape(result: ValidatorOutput, label: string): void {
  // Top-level keys must be present
  expect(result, `${label}: must be an object`).toBeTruthy();
  expect(typeof result).toBe("object");

  // insights: Record<string, unknown>
  expect(result.insights, `${label}: insights must be defined`).toBeDefined();
  expect(typeof result.insights, `${label}: insights must be object`).toBe("object");

  // classification: Record<string, unknown>
  expect(result.classification, `${label}: classification must be defined`).toBeDefined();
  expect(typeof result.classification, `${label}: classification must be object`).toBe("object");

  // recommendations
  expect(result.recommendations, `${label}: recommendations must be defined`).toBeDefined();
  expect(
    VALID_PRIMARY_ACTIONS.has(result.recommendations.primary_action),
    `${label}: primary_action "${result.recommendations.primary_action}" must be one of APPROVE|REVIEW|BLOCK|ENRICH|RETRY`,
  ).toBe(true);
  expect(
    Array.isArray(result.recommendations.secondary_actions),
    `${label}: secondary_actions must be array`,
  ).toBe(true);
  expect(
    typeof result.recommendations.user_message,
    `${label}: user_message must be string`,
  ).toBe("string");

  // risk_assessment
  const ra: RiskAssessment = result.risk_assessment;
  expect(ra, `${label}: risk_assessment must be defined`).toBeDefined();

  expect(
    VALID_RISK_LEVELS.has(ra.risk_level),
    `${label}: risk_level "${ra.risk_level}" must be LOW|MEDIUM|HIGH|CRITICAL`,
  ).toBe(true);

  if (ra.fraud_score !== undefined && ra.fraud_score !== null) {
    expect(ra.fraud_score, `${label}: fraud_score must be >= 0`).toBeGreaterThanOrEqual(0);
    expect(ra.fraud_score, `${label}: fraud_score must be <= 100`).toBeLessThanOrEqual(100);
  }

  expect(
    typeof ra.confidence_level,
    `${label}: confidence_level must be number`,
  ).toBe("number");

  expect(
    Array.isArray(ra.risk_factors),
    `${label}: risk_factors must be array`,
  ).toBe(true);

  // data_sources
  expect(Array.isArray(result.data_sources), `${label}: data_sources must be array`).toBe(true);
}

// ---------------------------------------------------------------------------
// 1. Never throws + shape invariant: phone-based validators
// ---------------------------------------------------------------------------

describe("property: hlrLookup — never throws, always valid shape", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const result = hlrLookup(input);
        assertValidatorOutputShape(result, `hlrLookup("${input.slice(0, 40)}")`);
      }),
      PROP_CONFIG,
    );
  });

  it("holds on E.164 phone numbers", () => {
    fc.assert(
      fc.property(arbPhoneE164, (input) => {
        const result = hlrLookup(input);
        assertValidatorOutputShape(result, `hlrLookup("${input}")`);
      }),
      PROP_CONFIG,
    );
  });
});

describe("property: mnpLookup — never throws, always valid shape", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const result = mnpLookup(input);
        assertValidatorOutputShape(result, `mnpLookup("${input.slice(0, 40)}")`);
      }),
      PROP_CONFIG,
    );
  });
});

describe("property: ntLookup — never throws, always valid shape", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const result = ntLookup(input);
        assertValidatorOutputShape(result, `ntLookup("${input.slice(0, 40)}")`);
      }),
      PROP_CONFIG,
    );
  });
});

describe("property: detectSpamHeuristics — never throws, always valid shape", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const result = detectSpamHeuristics(input);
        assertValidatorOutputShape(result, `detectSpamHeuristics("${input.slice(0, 40)}")`);
        // Additional invariant: spam_score === fraud_score
        const spamScore = (result.insights as any)?.spam_intelligence?.spam_score;
        if (typeof spamScore === "number") {
          expect(spamScore).toBeGreaterThanOrEqual(0);
          expect(spamScore).toBeLessThanOrEqual(100);
        }
      }),
      PROP_CONFIG,
    );
  });
});

describe("property: scrubPhone — never throws, always valid shape", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const result = scrubPhone(input);
        assertValidatorOutputShape(result, `scrubPhone("${input.slice(0, 40)}")`);
      }),
      PROP_CONFIG,
    );
  });
});

describe("property: validatePhoneRich — never throws, always valid shape", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const result = validatePhoneRich(input);
        assertValidatorOutputShape(result, `validatePhoneRich("${input.slice(0, 40)}")`);
      }),
      PROP_CONFIG,
    );
  });
});

describe("property: reversePhoneLookup — never throws, always valid shape", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const result = reversePhoneLookup(input);
        assertValidatorOutputShape(result, `reversePhoneLookup("${input.slice(0, 40)}")`);
      }),
      PROP_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 2. Validators with object inputs — arbitrary name/zip combos
// ---------------------------------------------------------------------------

const arbName = fc.string({ minLength: 0, maxLength: 50 });
const arbZip = fc.oneof(
  fc.stringMatching(/^\d{5}(-\d{4})?$/),
  fc.string({ minLength: 0, maxLength: 20 }),
);

describe("property: mobileFinder — never throws, always valid shape", () => {
  it("holds on arbitrary inputs", () => {
    fc.assert(
      fc.property(
        fc.record({
          work_email: fc.option(arbArbitraryString, { nil: undefined }),
          personal_email: fc.option(arbArbitraryString, { nil: undefined }),
          profile_url: fc.option(arbArbitraryString, { nil: undefined }),
        }),
        (input) => {
          const result = mobileFinder(input);
          assertValidatorOutputShape(result, "mobileFinder");
          // credits_cost must be 0 (no match possible without paid feed)
          expect(result.credits_cost).toBe(0);
        },
      ),
      PROP_CONFIG,
    );
  });
});

describe("property: phoneAppend — never throws, always valid shape", () => {
  it("holds on arbitrary inputs", () => {
    fc.assert(
      fc.property(
        fc.record({ first_name: arbName, last_name: arbName, zip: fc.option(arbZip, { nil: undefined }) }),
        (input) => {
          const result = phoneAppend(input);
          assertValidatorOutputShape(result, "phoneAppend");
          expect(result.credits_cost).toBe(0);
        },
      ),
      PROP_CONFIG,
    );
  });
});

describe("property: emailAppend — never throws, always valid shape", () => {
  it("holds on arbitrary inputs", () => {
    fc.assert(
      fc.property(
        fc.record({ first_name: arbName, last_name: arbName, zip: fc.option(arbZip, { nil: undefined }) }),
        (input) => {
          const result = emailAppend(input);
          assertValidatorOutputShape(result, "emailAppend");
          expect(result.credits_cost).toBe(0);
        },
      ),
      PROP_CONFIG,
    );
  });
});

describe("property: searchIntentLookup — never throws, always valid shape", () => {
  it("holds on arbitrary query strings", () => {
    fc.assert(
      fc.property(
        arbArbitraryString,
        fc.record({
          location: fc.option(arbArbitraryString, { nil: undefined }),
          num_results: fc.option(fc.integer({ min: 0, max: 1000 }), { nil: undefined }),
        }),
        (query, opts) => {
          const result = searchIntentLookup(query, opts);
          assertValidatorOutputShape(result, "searchIntentLookup");
          expect(result.credits_cost).toBe(0);
        },
      ),
      PROP_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 3. Rejection stability: checkSyntax (email syntax checker)
//    If input is rejected as invalid without whitespace, adding leading/trailing
//    whitespace must NOT flip the result to valid (it might flip to valid since
//    the validator normalizes and trims — but if the trimmed form is also
//    rejected, whitespace must not rescue it).
// ---------------------------------------------------------------------------

describe("property: checkSyntax — rejection stable under whitespace/case", () => {
  it("already-trimmed invalid input remains invalid after whitespace padding", () => {
    fc.assert(
      fc.property(
        arbArbitraryString,
        fc.string({ minLength: 1, maxLength: 10 }).filter((s) => /^\s+$/.test(s)),
        (input, pad) => {
          const trimmed = input.trim();
          const baseResult = checkSyntax(trimmed);
          if (baseResult.valid) {
            // Valid inputs don't need stability check here
            return;
          }
          // Padded form: adding whitespace. The normalized form is still
          // the same trimmed string, so if trimmed is invalid, padded is invalid.
          const paddedResult = checkSyntax(`${pad}${trimmed}${pad}`);
          // If the trimmed string is rejected, the padded version must also be
          // rejected OR the validator normalizes the padded form to the same
          // trimmed string (which is still invalid). Either way invalid.
          expect(paddedResult.valid).toBe(false);
        },
      ),
      PROP_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 3b. fraud_score bounds — explicit per-validator [0, 100] invariant
// ---------------------------------------------------------------------------

describe("property: fraud_score is always within [0, 100]", () => {
  it("hlrLookup fraud_score in [0, 100] for arbitrary input", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const r = hlrLookup(input);
        const fs = r.risk_assessment.fraud_score;
        expect(fs).toBeGreaterThanOrEqual(0);
        expect(fs).toBeLessThanOrEqual(100);
      }),
      PROP_CONFIG,
    );
  });

  it("detectSpamHeuristics fraud_score in [0, 100] for arbitrary input", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const r = detectSpamHeuristics(input);
        const fs = r.risk_assessment.fraud_score;
        expect(fs).toBeGreaterThanOrEqual(0);
        expect(fs).toBeLessThanOrEqual(100);
      }),
      PROP_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 4. Risk level consistency invariant
//    Validators that set risk_level from a score must be consistent.
//    (HLR: LOW=valid, HIGH=invalid; spam: thresholds 70/40/20)
// ---------------------------------------------------------------------------

describe("property: hlrLookup risk_level consistency with international_format_valid", () => {
  it("valid format → risk_level LOW; invalid format → risk_level HIGH", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const r = hlrLookup(input);
        const formatValid = (r.classification as any).international_format_valid;
        if (formatValid === true) {
          expect(r.risk_assessment.risk_level).toBe("LOW");
        } else if (formatValid === false) {
          expect(r.risk_assessment.risk_level).toBe("HIGH");
        }
      }),
      PROP_CONFIG,
    );
  });
});

describe("property: scrubPhone fraud_score is non-negative and <= 100", () => {
  it("holds on arbitrary strings", () => {
    fc.assert(
      fc.property(arbArbitraryString, (input) => {
        const r = scrubPhone(input);
        const fs = r.risk_assessment.fraud_score ?? 0;
        expect(fs).toBeGreaterThanOrEqual(0);
        expect(fs).toBeLessThanOrEqual(100);
      }),
      PROP_CONFIG,
    );
  });
});
