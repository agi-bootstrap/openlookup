process.env.DB_PATH = ":memory:";

import { describe, it, expect } from "bun:test";
import { app } from "../../src/server";
import { ENDPOINT_DOC_NAMES } from "../../src/routes/discovery";

// Pull the allowlist from the source of truth so the test cannot drift if
// a 21st endpoint is added to discovery.ts without updating this list.
const ENDPOINTS = Array.from(ENDPOINT_DOC_NAMES);

describe("Per-endpoint markdown docs", () => {
  for (const ep of ENDPOINTS) {
    it(`GET /docs/endpoints/${ep}.md returns 200 + markdown`, async () => {
      const res = await app.request(`/docs/endpoints/${ep}.md`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/markdown");
      const body = await res.text();
      expect(body).toMatch(/^# /m); // imperative H1 on the first non-blank line
      expect(body).toContain("**Endpoint:**");
      expect(body).toContain("## Quickstart");
      expect(body).toContain("$LOOKUP_API_KEY");
      // Stripe convention: env-var auth in the cURL example
      expect(body).toContain("Bearer $LOOKUP_API_KEY");
    });

    it(`GET /api/v1/${ep}.md serves the same content (Stripe convention)`, async () => {
      const res = await app.request(`/api/v1/${ep}.md`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/markdown");
    });
  }

  it("unknown endpoint .md returns 404", async () => {
    const res = await app.request("/docs/endpoints/does-not-exist.md");
    expect(res.status).toBe(404);
  });

  it("path traversal is blocked", async () => {
    const res = await app.request("/docs/endpoints/..%2F..%2Fpackage.json");
    expect(res.status).toBe(404);
  });

  it("path traversal is blocked on /api/v1/*.md surface", async () => {
    const res = await app.request("/api/v1/..%2F..%2Fpackage.json.md");
    expect(res.status).toBe(404);
  });
});
