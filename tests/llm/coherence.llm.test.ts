/**
 * LLM coherence test suite (opt-in, non-deterministic).
 *
 * For a representative set of API endpoints, calls the real in-process API
 * and feeds (input, response JSON) to the coherence judge. Asserts:
 *   - No individual case results in "hardfail"
 *   - No more than 30% of cases result in "softfail"
 *
 * Auto-skips when ANTHROPIC_API_KEY is not set.
 */

process.env["DB_PATH"] = ":memory:";

import { it, expect, beforeAll } from "bun:test";
import { seedKeyAndOrg, callApi } from "../helpers/app";
import { llmDescribe, rubricText, aggregate } from "../helpers/llm-judge";
import type { SeededKey } from "../helpers/app";

// ---------------------------------------------------------------------------
// fetch stub for website endpoints (prevent live network calls)
// ---------------------------------------------------------------------------
const STUB_HTML =
  "<!DOCTYPE html><html><head><title>Test</title></head>" +
  "<body><p>Integration test stub.</p></body></html>";

const originalFetch = globalThis.fetch;

// ---------------------------------------------------------------------------
// Shared rubric for coherence evaluation
// ---------------------------------------------------------------------------
const COHERENCE_RUBRIC = rubricText(`
1. INTERNAL CONSISTENCY: The response is internally consistent.
   - If success is true, the data object must be present and non-empty.
   - If success is false, the error object must be present with message, code, and type.
   - fraud_score and risk_level must agree: HIGH risk requires fraud_score >= 60; LOW risk
     requires fraud_score <= 30; MEDIUM is between 30 and 70.
   - primary_action must match risk_level: APPROVE for LOW, REVIEW for MEDIUM, BLOCK for HIGH.
     Exceptions must be explicitly justified by risk_factors.

2. SEMANTIC APPROPRIATENESS: The response is appropriate for the input.
   - A format-invalid input (e.g. "not-a-phone") must return success:false with code
     VALIDATION_FAILED, NOT a success:true response.
   - A valid well-formed input that passes parsing must return success:true with data.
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

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

llmDescribe("LLM Coherence — representative endpoints", () => {
  let key: SeededKey;

  beforeAll(() => {
    // @ts-expect-error Bun's typeof fetch requires .preconnect which stubs don't need
    globalThis.fetch = async (
      _input: string | Request | URL,
      _init?: RequestInit,
    ): Promise<Response> => {
      const encoded = new TextEncoder().encode(STUB_HTML);
      return new Response(encoded, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-length": String(encoded.byteLength),
        },
      });
    };
    key = seedKeyAndOrg("enterprise");
  });

  // Track aggregate results across cases
  const results: Array<{ name: string; result: "pass" | "softfail" | "hardfail" }> = [];

  // Helper to run one coherence case and collect result
  async function runCase(
    name: string,
    path: string,
    body: unknown,
    token: string,
    method = "POST",
  ): Promise<void> {
    const res = await callApi(path, body, token, method, {
      "X-Forwarded-For": `10.0.1.${Math.floor(Math.random() * 200)}`,
    });
    const responseJson = await res.json();
    const candidate = JSON.stringify(
      {
        endpoint: path,
        input: body,
        httpStatus: res.status,
        response: responseJson,
      },
      null,
      2,
    );

    const agg = await aggregate({ rubric: COHERENCE_RUBRIC, candidate }, 3);
    if (agg.flake) console.warn(`[coherence] ${name}: ${agg.flake}`);
    results.push({ name, result: agg.result });
  }

  // ── Happy-path cases ──────────────────────────────────────────────────────

  it("phone: valid US mobile is coherent", async () => {
    await runCase("phone-valid", "/api/v1/phone", { phone_number: "+14155552671" }, key.token);
    const r = results.find((r) => r.name === "phone-valid");
    expect(r?.result, `phone-valid should pass or softfail, got ${r?.result}`).not.toBe("hardfail");
  });

  it("email: valid Gmail is coherent", async () => {
    await runCase("email-valid", "/api/v1/email", { email: "test@gmail.com" }, key.token);
    const r = results.find((r) => r.name === "email-valid");
    expect(r?.result).not.toBe("hardfail");
  });

  it("email: disposable domain is flagged coherently", async () => {
    await runCase(
      "email-disposable",
      "/api/v1/email",
      { email: "user@mailinator.com" },
      key.token,
    );
    const r = results.find((r) => r.name === "email-disposable");
    expect(r?.result).not.toBe("hardfail");
  });

  it("ip: public IP (8.8.8.8) is coherent", async () => {
    await runCase("ip-public", "/api/v1/ip", { ip: "8.8.8.8" }, key.token);
    const r = results.find((r) => r.name === "ip-public");
    expect(r?.result).not.toBe("hardfail");
  });

  it("ip: private IP (192.168.1.1) is coherent", async () => {
    await runCase("ip-private", "/api/v1/ip", { ip: "192.168.1.1" }, key.token);
    const r = results.find((r) => r.name === "ip-private");
    expect(r?.result).not.toBe("hardfail");
  });

  it("phone-spam: heuristic scoring is coherent", async () => {
    await runCase(
      "phone-spam",
      "/api/v1/phone-spam",
      { phone_number: "+14155552671" },
      key.token,
    );
    const r = results.find((r) => r.name === "phone-spam");
    expect(r?.result).not.toBe("hardfail");
  });

  it("phone-scrub: combined scrub result is coherent", async () => {
    await runCase(
      "phone-scrub",
      "/api/v1/phone-scrub",
      { phone_number: "+14155552671" },
      key.token,
    );
    const r = results.find((r) => r.name === "phone-scrub");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── Malformed-input / error-path cases ───────────────────────────────────

  it("phone: garbage input returns clean 400 error", async () => {
    await runCase(
      "phone-bad-input",
      "/api/v1/phone",
      { phone_number: "not-a-phone" },
      key.token,
    );
    const r = results.find((r) => r.name === "phone-bad-input");
    expect(r?.result).not.toBe("hardfail");
  });

  it("email: completely missing email field returns clean 400", async () => {
    await runCase("email-missing-field", "/api/v1/email", {}, key.token);
    const r = results.find((r) => r.name === "email-missing-field");
    expect(r?.result).not.toBe("hardfail");
  });

  it("ip: invalid IP string returns clean 400 error", async () => {
    await runCase("ip-bad-input", "/api/v1/ip", { ip: "not.an.ip.address" }, key.token);
    const r = results.find((r) => r.name === "ip-bad-input");
    expect(r?.result).not.toBe("hardfail");
  });

  it("phone: missing Authorization returns 401", async () => {
    // Pass undefined token → unauthenticated
    await runCase("phone-no-auth", "/api/v1/phone", { phone_number: "+14155552671" }, "");
    const r = results.find((r) => r.name === "phone-no-auth");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── Threshold assertion (run last using a named test) ────────────────────

  it("suite threshold: ≤30% softfail across all cases", () => {
    if (results.length === 0) {
      // No results means all prior tests skipped (shouldn't happen within llmDescribe)
      return;
    }
    const softfails = results.filter((r) => r.result === "softfail").length;
    const hardfails = results.filter((r) => r.result === "hardfail").length;
    const softfailRate = softfails / results.length;

    console.info(
      `[coherence] Results: ${results.length} cases, ${hardfails} hardfail, ` +
        `${softfails} softfail (${(softfailRate * 100).toFixed(1)}%), ` +
        `${results.filter((r) => r.result === "pass").length} pass`,
    );

    expect(hardfails, `${hardfails} hardfail case(s) detected`).toBe(0);
    expect(
      softfailRate,
      `Softfail rate ${(softfailRate * 100).toFixed(1)}% exceeds 30% threshold. ` +
        `Cases: ${results.map((r) => `${r.name}=${r.result}`).join(", ")}`,
    ).toBeLessThanOrEqual(0.3);
  });
});
