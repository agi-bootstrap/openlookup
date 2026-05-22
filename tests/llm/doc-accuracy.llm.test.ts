/**
 * LLM doc-accuracy test suite (opt-in, non-deterministic).
 *
 * For a sample of endpoints: feeds (a doc excerpt, a real request+response)
 * to the doc-accuracy judge — "does the doc accurately describe the observed
 * behavior?" Aggregates over 3 runs with same pass/softfail/hardfail rules.
 *
 * Auto-skips when ANTHROPIC_API_KEY is not set.
 */

process.env["DB_PATH"] = ":memory:";

import { it, expect, beforeAll } from "bun:test";
import { seedKeyAndOrg, callApi } from "../helpers/app";
import { llmDescribe, rubricText, aggregate } from "../helpers/llm-judge";
import type { SeededKey } from "../helpers/app";

// ---------------------------------------------------------------------------
// fetch stub for website endpoints
// ---------------------------------------------------------------------------
const STUB_HTML =
  "<!DOCTYPE html><html><head><title>Test</title></head>" +
  "<body><p>Integration test stub.</p></body></html>";

// ---------------------------------------------------------------------------
// Doc excerpts from openapi.json / llms.txt
// ---------------------------------------------------------------------------
const DOC_EXCERPTS: Record<string, string> = {
  phone: [
    "POST /api/v1/phone — Parse a phone number with libphonenumber-js and return validity,",
    "country, line type (mobile/landline/VoIP/toll-free), E.164 form, and risk scoring.",
    "Format-invalid input returns HTTP 400 with VALIDATION_FAILED.",
    "The response envelope shape is: {success:true, data:{request, insights, classification,",
    "metadata, recommendations, risk_assessment}}.",
  ].join(" "),

  email: [
    "POST /api/v1/email — Check syntax + DNS MX + disposable-domain list + role-based-local-part.",
    "Format-invalid (no @, control chars) returns HTTP 400.",
    "Semantically invalid but shape-OK (no MX) returns HTTP 200 with low quality scores.",
    "classification must include: is_deliverable, is_disposable, is_role_based.",
  ].join(" "),

  ip: [
    "POST /api/v1/ip — Backed by MaxMind GeoLite2 when available; degrades to country_code=ZZ",
    "if missing. Private/loopback/link-local ranges return classification.service_type=PRIVATE_NETWORK.",
    "Format-invalid IP strings return HTTP 400.",
  ].join(" "),

  "phone-spam": [
    "POST /api/v1/phone-spam — Heuristic-only scoring using digit-entropy + line-type signals.",
    "data_sources will include 'heuristic-only' — surface this to end-users; the score",
    "is not derived from a community-report database.",
  ].join(" "),

  auth: [
    "Auth: Authorization: Bearer <key>.",
    "Missing or invalid key returns HTTP 401 with code UNAUTHORIZED.",
    "Error envelope: {success:false, error:{message, code, type}}.",
  ].join(" "),

  credits: [
    "HTTP 402 Insufficient Credits is returned when the org's credit balance is exhausted.",
    "Error envelope: {success:false, error:{code: INSUFFICIENT_CREDITS}}.",
    "For success-based-billing endpoints, credits_used: 0 when no result is found.",
  ].join(" "),
};

// ---------------------------------------------------------------------------
// Rubric
// ---------------------------------------------------------------------------
const DOC_ACCURACY_RUBRIC = rubricText(`
You are comparing an API documentation excerpt against an actual observed request+response.

Judge whether the documentation ACCURATELY describes the observed behavior.

1. STATUS CODE ACCURACY: If the doc says a certain condition produces a given HTTP status
   code (e.g. "format-invalid returns 400"), verify the observed response status matches.
   Mismatch → FAIL.

2. ENVELOPE SHAPE: If the doc specifies the response envelope shape (fields like data,
   insights, classification, metadata, recommendations, risk_assessment), verify those
   top-level fields are present in the observed response. Missing documented fields → FAIL.

3. ERROR FORMAT: If the doc says errors include {message, code, type}, verify all three
   are present in error responses. Missing field → FAIL.

4. SPECIFIC CLAIMS: If the doc makes a specific claim (e.g. "data_sources includes
   heuristic-only", "PRIVATE_NETWORK for private IPs"), verify that claim holds in the
   observed response. Unverifiable claim is ambiguous → score FAIL per leniency rules.

5. EXTRA UNDOCUMENTED FIELDS: Presence of extra fields NOT in the doc is acceptable —
   do NOT fail for that. Only fail if DOCUMENTED fields are absent or DOCUMENTED behavior
   contradicts observed behavior.

Score PASS only if ALL claims in the doc that are observable in the response are verified.
`);

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

llmDescribe("LLM Doc Accuracy — endpoint documentation vs observed behavior", () => {
  let key: SeededKey;
  let zeroCredKey: SeededKey;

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
    zeroCredKey = seedKeyAndOrg("enterprise", 0); // for 402 tests
  });

  const results: Array<{ name: string; result: "pass" | "softfail" | "hardfail" }> = [];

  async function runDocCase(
    name: string,
    docExcerpt: string,
    path: string,
    body: unknown,
    token: string,
    method = "POST",
  ): Promise<void> {
    const res = await callApi(path, body, token, method, {
      "X-Forwarded-For": `10.0.2.${Math.floor(Math.random() * 200)}`,
    });
    const responseJson = await res.json();
    const candidate = JSON.stringify(
      {
        documentationExcerpt: docExcerpt,
        observedRequest: { method, path, body },
        observedHttpStatus: res.status,
        observedResponseBody: responseJson,
      },
      null,
      2,
    );

    const agg = await aggregate({ rubric: DOC_ACCURACY_RUBRIC, candidate }, 3);
    if (agg.flake) console.warn(`[doc-accuracy] ${name}: ${agg.flake}`);
    results.push({ name, result: agg.result });
  }

  // ── Phone endpoint ──────────────────────────────────────────────────────

  it("phone: doc describes happy-path response shape correctly", async () => {
    await runDocCase(
      "phone-happy",
      DOC_EXCERPTS["phone"]!,
      "/api/v1/phone",
      { phone_number: "+14155552671" },
      key.token,
    );
    const r = results.find((r) => r.name === "phone-happy");
    expect(r?.result).not.toBe("hardfail");
  });

  it("phone: doc says format-invalid → 400 VALIDATION_FAILED", async () => {
    await runDocCase(
      "phone-400",
      DOC_EXCERPTS["phone"]!,
      "/api/v1/phone",
      { phone_number: "garbage" },
      key.token,
    );
    const r = results.find((r) => r.name === "phone-400");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── Email endpoint ──────────────────────────────────────────────────────

  it("email: doc describes happy-path Gmail response correctly", async () => {
    await runDocCase(
      "email-happy",
      DOC_EXCERPTS["email"]!,
      "/api/v1/email",
      { email: "test@gmail.com" },
      key.token,
    );
    const r = results.find((r) => r.name === "email-happy");
    expect(r?.result).not.toBe("hardfail");
  });

  it("email: doc says format-invalid → 400 (no @ char)", async () => {
    await runDocCase(
      "email-400",
      DOC_EXCERPTS["email"]!,
      "/api/v1/email",
      { email: "not-an-email" },
      key.token,
    );
    const r = results.find((r) => r.name === "email-400");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── IP endpoint ──────────────────────────────────────────────────────────

  it("ip: doc describes private IP → PRIVATE_NETWORK correctly", async () => {
    await runDocCase(
      "ip-private",
      DOC_EXCERPTS["ip"]!,
      "/api/v1/ip",
      { ip: "192.168.1.1" },
      key.token,
    );
    const r = results.find((r) => r.name === "ip-private");
    expect(r?.result).not.toBe("hardfail");
  });

  it("ip: doc says format-invalid IP → 400", async () => {
    await runDocCase(
      "ip-400",
      DOC_EXCERPTS["ip"]!,
      "/api/v1/ip",
      { ip: "300.300.300.300" },
      key.token,
    );
    const r = results.find((r) => r.name === "ip-400");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── phone-spam endpoint ──────────────────────────────────────────────────

  it("phone-spam: doc says heuristic-only in data_sources", async () => {
    await runDocCase(
      "phone-spam-heuristic",
      DOC_EXCERPTS["phone-spam"]!,
      "/api/v1/phone-spam",
      { phone_number: "+14155552671" },
      key.token,
    );
    const r = results.find((r) => r.name === "phone-spam-heuristic");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── Auth docs ─────────────────────────────────────────────────────────────

  it("auth: doc says missing key → 401 UNAUTHORIZED with error envelope", async () => {
    await runDocCase(
      "auth-401",
      DOC_EXCERPTS["auth"]!,
      "/api/v1/phone",
      { phone_number: "+14155552671" },
      "", // no token
    );
    const r = results.find((r) => r.name === "auth-401");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── Credits docs ─────────────────────────────────────────────────────────

  it("credits: doc says exhausted credits → 402 INSUFFICIENT_CREDITS", async () => {
    await runDocCase(
      "credits-402",
      DOC_EXCERPTS["credits"]!,
      "/api/v1/phone",
      { phone_number: "+14155552671" },
      zeroCredKey.token,
    );
    const r = results.find((r) => r.name === "credits-402");
    expect(r?.result).not.toBe("hardfail");
  });

  // ── Threshold assertion ───────────────────────────────────────────────────

  it("suite threshold: ≤30% softfail across all cases", () => {
    if (results.length === 0) return;

    const softfails = results.filter((r) => r.result === "softfail").length;
    const hardfails = results.filter((r) => r.result === "hardfail").length;
    const softfailRate = softfails / results.length;

    console.info(
      `[doc-accuracy] Results: ${results.length} cases, ${hardfails} hardfail, ` +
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
