import { describe, it, expect, mock, beforeAll, afterAll } from "bun:test";
import { domainSeoIntelligence } from "../../src/validators/domain-seo-intelligence";
import { maskVolatile } from "../helpers/envelope";

// ─── Network isolation ────────────────────────────────────────────────────────
//
// domainSeoIntelligence makes real DNS queries and a real HTTPS fetch with
// no dependency-injection point. Tests achieve isolation via:
//
//   1. globalThis.fetch replacement (safe to swap at any time)
//   2. Relying on the safe() wrapper: DNS functions that throw simply return null
//      in the output. In CI/test environments, most DNS queries either NXDOMAIN
//      or time out, giving us the "all-null DNS" branch naturally.
//      We explicitly test by providing minimal DNS stubs via mock.module only
//      when strictly necessary.
//
// The mock.module("node:dns/promises") approach is avoided here because it leaks
// across test files when Bun batches multiple files into one worker process.
// Instead we test:
//   - "HTTP reachable" branch: mock fetch to return 200 (DNS null is acceptable)
//   - "HTTP unreachable" branch: mock fetch to throw (all DNS also null)
//   - "HTTP 404" branch: mock fetch to return 404
//   - static/structural fields that are independent of DNS/HTTP values

// ─── fetch stubs ─────────────────────────────────────────────────────────────

const ORIGINAL_FETCH = globalThis.fetch;

function stubFetch200(opts: {
  server?: string;
  cfRay?: string;
  xServedBy?: string;
  xAmzCfId?: string;
  body?: string;
} = {}): void {
  const { server = null, cfRay = null, xServedBy = null, xAmzCfId = null, body = "" } = opts;
  globalThis.fetch = mock(async (_url: string, _options?: RequestInit) => ({
    status: 200,
    headers: {
      get: (h: string) => {
        if (h === "server") return server;
        if (h === "cf-ray") return cfRay;
        if (h === "x-served-by") return xServedBy;
        if (h === "x-amz-cf-id") return xAmzCfId;
        return null;
      },
    },
    text: async () => body,
  })) as unknown as typeof globalThis.fetch;
}

function stubFetch404(): void {
  globalThis.fetch = mock(async () => ({
    status: 404,
    headers: { get: (_h: string) => null },
    text: async () => "",
  })) as unknown as typeof globalThis.fetch;
}

function stubFetchThrows(): void {
  globalThis.fetch = mock(async () => {
    throw new Error("ECONNREFUSED");
  }) as unknown as typeof globalThis.fetch;
}

function restoreFetch(): void {
  globalThis.fetch = ORIGINAL_FETCH;
}

// ─── Spec-derived layer ──────────────────────────────────────────────────────
//
// Branches in domainSeoIntelligence:
//   1. reachable = true  (httpStatus !== null && httpStatus < 400)
//      → classification.domain_status = "REACHABLE"
//      → recommendations.primary_action = "APPROVE"
//      → risk_assessment: { risk_level: "LOW", fraud_score: 5, risk_factors: [] }
//
//   2. reachable = false (httpStatus null OR >= 400)
//      → classification.domain_status = "UNREACHABLE"
//      → recommendations.primary_action = "REVIEW"
//      → risk_assessment: { risk_level: "MEDIUM", fraud_score: 40, risk_factors: ["UNREACHABLE_DOMAIN"] }
//
//   DNS sub-branches (all wrapped by safe() — errors become null):
//   - ns present → dns_health = "OK"; absent → dns_health = "ISSUE"
//   - mx.length > 0 → mail_capable = true; else false
//   - txt includes "v=spf1..." → has_spf = true; else false
//
//   CDN sub-branches (from fetch response headers):
//   - cf-ray present → cdn = "Cloudflare"
//   - x-served-by starts with "cache-" → cdn = "Fastly"
//   - x-amz-cf-id present → cdn = "CloudFront"
//   - none → cdn = null
//
//   Static fields (always identical regardless of input):
//   - insights.seo_authority: all null with a note string
//   - data_sources: ["dns", "live_http_fetch"]
//   - risk_assessment.confidence_level: 70

// ─── Input cleaning ───────────────────────────────────────────────────────────

describe("domainSeoIntelligence — domain input cleaning", () => {
  beforeAll(() => {
    stubFetchThrows(); // we only care about the domain field, HTTP failure is fine
  });
  afterAll(restoreFetch);

  it("strips https:// prefix from domain", async () => {
    const r = await domainSeoIntelligence("https://example.com/path");
    expect(r.insights.domain).toBe("example.com");
  });
  it("strips http:// prefix from domain", async () => {
    const r = await domainSeoIntelligence("http://example.com");
    expect(r.insights.domain).toBe("example.com");
  });
  it("lowercases domain before querying", async () => {
    const r = await domainSeoIntelligence("EXAMPLE.COM");
    expect(r.insights.domain).toBe("example.com");
  });
  it("strips trailing path from domain", async () => {
    const r = await domainSeoIntelligence("example.com/some/path");
    expect(r.insights.domain).toBe("example.com");
  });
});

// ─── Static SEO authority block ──────────────────────────────────────────────

describe("domainSeoIntelligence — seo_authority is always null (no paid integration)", () => {
  beforeAll(() => stubFetchThrows());
  afterAll(restoreFetch);

  it("sets domain_authority to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.domain_authority).toBeNull();
  });
  it("sets page_authority to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.page_authority).toBeNull();
  });
  it("sets backlinks_total to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.backlinks_total).toBeNull();
  });
  it("sets referring_domains to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.referring_domains).toBeNull();
  });
  it("sets organic_keywords to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.organic_keywords).toBeNull();
  });
  it("sets monthly_organic_traffic to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.monthly_organic_traffic).toBeNull();
  });
  it("sets trust_flow to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.trust_flow).toBeNull();
  });
  it("sets citation_flow to null", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.citation_flow).toBeNull();
  });
  it("includes a note about the missing paid integration", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.seo_authority.note).toBe(
      "Authority metrics require paid integration (Moz/Ahrefs/Majestic)",
    );
  });
  it("always reports dns and live_http_fetch as data_sources", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.data_sources).toEqual(["dns", "live_http_fetch"]);
  });
  it("always sets confidence_level to 70", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.risk_assessment.confidence_level).toBe(70);
  });
  it("sets has_dmarc to false (hardcoded — separate _dmarc query not implemented)", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.dns.has_dmarc).toBe(false);
  });
});

// ─── Branch 1: HTTP reachable (fetch returns 200) ────────────────────────────

describe("domainSeoIntelligence — reachable: HTTP 200, DNS fails (null), title present", () => {
  let r: Awaited<ReturnType<typeof domainSeoIntelligence>>;

  beforeAll(async () => {
    stubFetch200({
      server: "nginx",
      body: "<html><head><title>Example Domain</title></head></html>",
    });
    r = await domainSeoIntelligence("example.com");
  });
  afterAll(restoreFetch);

  it("sets reachability.http_status to 200", () => {
    expect(r.insights.reachability.http_status).toBe(200);
  });
  it("sets reachability.reachable to true for HTTP 200", () => {
    expect(r.insights.reachability.reachable).toBe(true);
  });
  it("sets infrastructure.server from the Server response header", () => {
    expect(r.insights.infrastructure.server).toBe("nginx");
  });
  it("sets page_meta.title to the extracted <title> text", () => {
    expect(r.insights.page_meta.title).toBe("Example Domain");
  });
  it("classifies domain_status as REACHABLE", () => {
    expect(r.classification.domain_status).toBe("REACHABLE");
  });
  it("classifies dns_health based on NS resolution (may be OK or ISSUE depending on network)", () => {
    // dns_health is "OK" if ns !== null, "ISSUE" if ns === null.
    // Real DNS for example.com resolves in environments with network access.
    // We assert the field is one of the two expected values.
    expect(["OK", "ISSUE"]).toContain(r.classification.dns_health);
  });
  it("classifies mail_capable as boolean based on MX resolution", () => {
    // mail_capable depends on real DNS — assert it is a boolean
    expect(typeof r.classification.mail_capable).toBe("boolean");
  });
  it("recommends APPROVE for a reachable domain", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("has empty secondary_actions for a reachable domain", () => {
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("has empty business_rules object", () => {
    expect(r.recommendations.business_rules).toEqual({});
  });
  it("sets user_message for reachable domain", () => {
    expect(r.recommendations.user_message).toBe("Domain reachable; DNS healthy.");
  });
  it("scores LOW risk with fraud_score 5 for a reachable domain", () => {
    expect(r.risk_assessment).toEqual({
      risk_level: "LOW",
      fraud_score: 5,
      risk_factors: [],
      confidence_level: 70,
    });
  });
});

// ─── Branch 1b: title extraction edge cases ───────────────────────────────────

describe("domainSeoIntelligence — title extraction: no <title> tag → title null", () => {
  beforeAll(() => {
    stubFetch200({ body: "<html><head></head><body>No title here</body></html>" });
  });
  afterAll(restoreFetch);

  it("sets page_meta.title to null when no <title> tag in body", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.page_meta.title).toBeNull();
  });
});

describe("domainSeoIntelligence — title extraction: title truncated at 200 chars", () => {
  const longTitle = "A".repeat(250);
  beforeAll(() => {
    stubFetch200({ body: `<html><head><title>${longTitle}</title></head></html>` });
  });
  afterAll(restoreFetch);

  it("truncates title to 200 characters", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.page_meta.title).toBe("A".repeat(200));
    expect(r.insights.page_meta.title!.length).toBe(200);
  });
});

// ─── Branch 2: HTTP unreachable (fetch throws) ───────────────────────────────

describe("domainSeoIntelligence — unreachable: fetch throws (connection refused)", () => {
  let r: Awaited<ReturnType<typeof domainSeoIntelligence>>;

  beforeAll(async () => {
    stubFetchThrows();
    r = await domainSeoIntelligence("nonexistent-xyz.invalid");
  });
  afterAll(restoreFetch);

  it("sets reachability.http_status to null when fetch throws", () => {
    expect(r.insights.reachability.http_status).toBeNull();
  });
  it("sets reachability.reachable to false when fetch throws", () => {
    expect(r.insights.reachability.reachable).toBe(false);
  });
  it("sets infrastructure.server to null when fetch throws", () => {
    expect(r.insights.infrastructure.server).toBeNull();
  });
  it("sets infrastructure.cdn to null when fetch throws", () => {
    expect(r.insights.infrastructure.cdn).toBeNull();
  });
  it("sets page_meta.title to null when fetch throws", () => {
    expect(r.insights.page_meta.title).toBeNull();
  });
  it("sets dns.txt_count to 0 when DNS fails", () => {
    expect(r.insights.dns.txt_count).toBe(0);
  });
  it("sets dns.has_spf to false when DNS fails", () => {
    expect(r.insights.dns.has_spf).toBe(false);
  });
  it("classifies domain_status as UNREACHABLE", () => {
    expect(r.classification.domain_status).toBe("UNREACHABLE");
  });
  it("classifies dns_health as ISSUE when NS records are null", () => {
    expect(r.classification.dns_health).toBe("ISSUE");
  });
  it("classifies mail_capable as false when MX null", () => {
    expect(r.classification.mail_capable).toBe(false);
  });
  it("recommends REVIEW for an unreachable domain", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("sets user_message for unreachable domain", () => {
    expect(r.recommendations.user_message).toBe(
      "Domain unreachable over HTTPS — verify ownership.",
    );
  });
  it("scores MEDIUM risk with fraud_score 40 and UNREACHABLE_DOMAIN factor", () => {
    expect(r.risk_assessment).toEqual({
      risk_level: "MEDIUM",
      fraud_score: 40,
      risk_factors: ["UNREACHABLE_DOMAIN"],
      confidence_level: 70,
    });
  });
});

// ─── Branch 3: HTTP 404 (reachable check fails since 404 >= 400) ─────────────

describe("domainSeoIntelligence — unreachable: HTTP 404 (>= 400 → not reachable)", () => {
  beforeAll(() => stubFetch404());
  afterAll(restoreFetch);

  it("sets reachability.http_status to 404", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.reachability.http_status).toBe(404);
  });
  it("sets reachability.reachable to false for HTTP 404 (>= 400)", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.reachability.reachable).toBe(false);
  });
  it("classifies domain_status as UNREACHABLE for HTTP 404", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.classification.domain_status).toBe("UNREACHABLE");
  });
  it("recommends REVIEW for HTTP 404 response", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("scores MEDIUM risk with UNREACHABLE_DOMAIN factor for 404", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
    expect(r.risk_assessment.fraud_score).toBe(40);
    expect(r.risk_assessment.risk_factors).toContain("UNREACHABLE_DOMAIN");
  });
});

// ─── CDN detection sub-branches ──────────────────────────────────────────────

describe("domainSeoIntelligence — CDN detection: Cloudflare (cf-ray header present)", () => {
  beforeAll(() => {
    stubFetch200({ cfRay: "abc123-LHR", body: "" });
  });
  afterAll(restoreFetch);

  it("sets cdn to Cloudflare when cf-ray header is present", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBe("Cloudflare");
  });
});

describe("domainSeoIntelligence — CDN detection: Fastly (x-served-by starts with 'cache-')", () => {
  beforeAll(() => {
    stubFetch200({ xServedBy: "cache-lhr1234-LHR", body: "" });
  });
  afterAll(restoreFetch);

  it("sets cdn to Fastly when x-served-by starts with 'cache-'", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBe("Fastly");
  });
  it("does not set cdn to Fastly when x-served-by does NOT start with 'cache-'", async () => {
    stubFetch200({ xServedBy: "production-server-1", body: "" });
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBeNull();
  });
});

describe("domainSeoIntelligence — CDN detection: CloudFront (x-amz-cf-id header present)", () => {
  beforeAll(() => {
    stubFetch200({ xAmzCfId: "AbCdEfGh123456", body: "" });
  });
  afterAll(restoreFetch);

  it("sets cdn to CloudFront when x-amz-cf-id is present", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBe("CloudFront");
  });
});

describe("domainSeoIntelligence — CDN detection: no CDN headers → cdn is null", () => {
  beforeAll(() => {
    stubFetch200({ body: "" }); // no cdn headers
  });
  afterAll(restoreFetch);

  it("sets cdn to null when no CDN headers are present", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBeNull();
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────
//
// We use the ".invalid" TLD for the snapshot so DNS always fails predictably
// (RFC 2606: .invalid is reserved, never resolves). The fetch is stubbed to
// return HTTP 200 so we capture the "reachable with null DNS" branch. This
// keeps the snapshot deterministic across network environments.

describe("characterization: domain-seo-intelligence — locks current behavior, may include bugs", () => {
  beforeAll(() => {
    stubFetch200({
      server: "nginx",
      cfRay: "abc123-LHR",
      body: "<html><head><title>Test Domain</title></head></html>",
    });
  });
  afterAll(restoreFetch);

  it("full output for reachable domain with null DNS (.invalid TLD, fetch stubbed 200)", async () => {
    // .invalid TLD: DNS always NXDOMAIN → all dns fields null/0/false
    // fetch stubbed 200 → reachable=true, cdn=Cloudflare, title=Test Domain
    const r = await domainSeoIntelligence("test.invalid");
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
