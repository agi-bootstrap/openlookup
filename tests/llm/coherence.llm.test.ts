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
import { llmDescribe, COHERENCE_RUBRIC, aggregate } from "../helpers/llm-judge";
import type { SeededKey } from "../helpers/app";

// ---------------------------------------------------------------------------
// fetch stub for website endpoints (prevent live network calls)
// ---------------------------------------------------------------------------
const STUB_HTML =
  "<!DOCTYPE html><html><head><title>Test</title></head>" +
  "<body><p>Integration test stub.</p></body></html>";

const originalFetch = globalThis.fetch;

// The coherence rubric is imported from tests/helpers/llm-judge.ts so the
// calibration suite measures the exact same judge this suite uses.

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
    // Fail loudly if the result set is empty — that means every case threw
    // upstream and the threshold check would otherwise pass silently.
    expect(
      results.length,
      "No coherence cases produced a result — every case threw upstream",
    ).toBeGreaterThan(0);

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
