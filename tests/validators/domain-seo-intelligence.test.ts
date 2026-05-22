import { describe, it, expect, mock, beforeAll, afterAll } from "bun:test";
import {
  domainSeoIntelligence,
  _setDnsResolverForTests,
  _restoreDnsResolver,
  type DnsResolver,
} from "../../src/validators/domain-seo-intelligence";
import { maskVolatile } from "../helpers/envelope";

// ─── Network isolation ────────────────────────────────────────────────────────
//
// domainSeoIntelligence performs DNS queries and an HTTPS fetch. Tests stay
// offline-deterministic via two clean injection points:
//
//   1. DNS — _setDnsResolverForTests / _restoreDnsResolver in the validator
//      source (mirrors the MxResolver pattern in src/validators/email.ts).
//      This lets us drive the dns_health / mail_capable / has_spf branches
//      with exact, known DNS records — without mocking node:dns/promises
//      (which would leak across test files in Bun's batched worker process).
//
//   2. HTTP — globalThis.fetch replacement (safe to swap at any time).
//
// Every describe block installs its stubs in beforeAll and tears them down in
// afterAll so suites never leak into one another.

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

// ─── DNS resolver stubs ──────────────────────────────────────────────────────

// All DNS records resolve cleanly: NS present, A present, MX present, SPF TXT.
const DNS_FULL: DnsResolver = {
  resolveNs: async () => ["ns1.example.com", "ns2.example.com"],
  resolve4: async () => ["93.184.216.34"],
  resolveMx: async () => [{ exchange: "mail.example.com", priority: 10 }],
  resolveTxt: async () => [["v=spf1 include:example.com ~all"]],
};

// Every DNS query throws (NXDOMAIN). safe() converts each to null.
const DNS_NXDOMAIN: DnsResolver = {
  resolveNs: async () => { throw new Error("ENOTFOUND"); },
  resolve4: async () => { throw new Error("ENOTFOUND"); },
  resolveMx: async () => { throw new Error("ENOTFOUND"); },
  resolveTxt: async () => { throw new Error("ENOTFOUND"); },
};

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
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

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
  beforeAll(() => {
    stubFetchThrows();
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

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

// ─── DNS branch: all records present (dns_health OK, mail_capable true, has_spf true) ─

describe("domainSeoIntelligence — DNS fully resolved (NS+A+MX+SPF present)", () => {
  let r: Awaited<ReturnType<typeof domainSeoIntelligence>>;

  beforeAll(async () => {
    stubFetch200({ server: "nginx", body: "<title>Example</title>" });
    _setDnsResolverForTests(DNS_FULL);
    r = await domainSeoIntelligence("example.com");
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("populates dns.ns with the resolved NS records", () => {
    expect(r.insights.dns.ns).toEqual(["ns1.example.com", "ns2.example.com"]);
  });
  it("populates dns.a with the resolved A records", () => {
    expect(r.insights.dns.a).toEqual(["93.184.216.34"]);
  });
  it("populates dns.mx with exchange and priority from MX records", () => {
    expect(r.insights.dns.mx).toEqual([{ exchange: "mail.example.com", priority: 10 }]);
  });
  it("sets dns.txt_count to the number of TXT records", () => {
    expect(r.insights.dns.txt_count).toBe(1);
  });
  it("sets dns.has_spf to true when a TXT record starts with v=spf1", () => {
    expect(r.insights.dns.has_spf).toBe(true);
  });
  it("classifies dns_health as OK when NS records are present", () => {
    expect(r.classification.dns_health).toBe("OK");
  });
  it("classifies mail_capable as true when MX records are present", () => {
    expect(r.classification.mail_capable).toBe(true);
  });
});

// ─── DNS branch: MX present but empty array → mail_capable false ──────────────

describe("domainSeoIntelligence — MX query returns empty array → mail_capable false", () => {
  let r: Awaited<ReturnType<typeof domainSeoIntelligence>>;

  beforeAll(async () => {
    stubFetch200({ body: "" });
    _setDnsResolverForTests({
      resolveNs: async () => ["ns1.example.com"],
      resolve4: async () => ["93.184.216.34"],
      resolveMx: async () => [], // empty MX list
      resolveTxt: async () => [],
    });
    r = await domainSeoIntelligence("example.com");
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("classifies mail_capable as false when MX list is empty (length 0)", () => {
    expect(r.classification.mail_capable).toBe(false);
  });
  it("still sets dns.mx to an empty array (not null) when MX resolves to []", () => {
    expect(r.insights.dns.mx).toEqual([]);
  });
  it("still classifies dns_health as OK when NS records present", () => {
    expect(r.classification.dns_health).toBe("OK");
  });
});

// ─── DNS branch: TXT record present without SPF → has_spf false ──────────────

describe("domainSeoIntelligence — TXT record present but no SPF → has_spf false", () => {
  let r: Awaited<ReturnType<typeof domainSeoIntelligence>>;

  beforeAll(async () => {
    stubFetch200({ body: "" });
    _setDnsResolverForTests({
      resolveNs: async () => ["ns1.example.com"],
      resolve4: async () => ["93.184.216.34"],
      resolveMx: async () => [{ exchange: "mail.example.com", priority: 10 }],
      resolveTxt: async () => [["google-site-verification=abc123"], ["some-other-record"]],
    });
    r = await domainSeoIntelligence("example.com");
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("sets has_spf to false when no TXT record starts with v=spf1", () => {
    expect(r.insights.dns.has_spf).toBe(false);
  });
  it("counts all non-SPF TXT records in txt_count", () => {
    expect(r.insights.dns.txt_count).toBe(2);
  });
});

// ─── DNS branch: all queries fail (dns_health ISSUE, mail_capable false) ─────

describe("domainSeoIntelligence — DNS NXDOMAIN (all queries fail → null)", () => {
  let r: Awaited<ReturnType<typeof domainSeoIntelligence>>;

  beforeAll(async () => {
    stubFetch200({ body: "" });
    _setDnsResolverForTests(DNS_NXDOMAIN);
    r = await domainSeoIntelligence("example.com");
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("sets dns.ns to null when resolveNs throws", () => {
    expect(r.insights.dns.ns).toBeNull();
  });
  it("sets dns.a to null when resolve4 throws", () => {
    expect(r.insights.dns.a).toBeNull();
  });
  it("sets dns.mx to null when resolveMx throws", () => {
    expect(r.insights.dns.mx).toBeNull();
  });
  it("sets dns.txt_count to 0 when resolveTxt throws", () => {
    expect(r.insights.dns.txt_count).toBe(0);
  });
  it("sets dns.has_spf to false when resolveTxt throws", () => {
    expect(r.insights.dns.has_spf).toBe(false);
  });
  it("classifies dns_health as ISSUE when NS records are null", () => {
    expect(r.classification.dns_health).toBe("ISSUE");
  });
  it("classifies mail_capable as false when MX records are null", () => {
    expect(r.classification.mail_capable).toBe(false);
  });
});

// ─── Branch 1: HTTP reachable (fetch returns 200) ────────────────────────────

describe("domainSeoIntelligence — reachable: HTTP 200, DNS fully resolved", () => {
  let r: Awaited<ReturnType<typeof domainSeoIntelligence>>;

  beforeAll(async () => {
    stubFetch200({
      server: "nginx",
      body: "<html><head><title>Example Domain</title></head></html>",
    });
    _setDnsResolverForTests(DNS_FULL);
    r = await domainSeoIntelligence("example.com");
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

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
  it("classifies dns_health as OK with fully-resolved DNS", () => {
    expect(r.classification.dns_health).toBe("OK");
  });
  it("classifies mail_capable as true with fully-resolved DNS", () => {
    expect(r.classification.mail_capable).toBe(true);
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
  it("sets user_message to 'Domain reachable; DNS healthy.' for reachable domain", () => {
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
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("sets page_meta.title to null when no <title> tag in body", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.page_meta.title).toBeNull();
  });
});

describe("domainSeoIntelligence — title extraction: title truncated at 200 chars", () => {
  const longTitle = "A".repeat(250);
  beforeAll(() => {
    stubFetch200({ body: `<html><head><title>${longTitle}</title></head></html>` });
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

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
    _setDnsResolverForTests(DNS_NXDOMAIN);
    r = await domainSeoIntelligence("nonexistent-xyz.invalid");
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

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
  it("sets user_message to the verify-ownership message for unreachable domain", () => {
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
  beforeAll(() => {
    stubFetch404();
    _setDnsResolverForTests(DNS_FULL);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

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
  it("still classifies dns_health as OK when DNS resolves but HTTP is 404", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.classification.dns_health).toBe("OK");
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
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("sets cdn to Cloudflare when cf-ray header is present", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBe("Cloudflare");
  });
});

describe("domainSeoIntelligence — CDN detection: Fastly (x-served-by starts with 'cache-')", () => {
  beforeAll(() => {
    stubFetch200({ xServedBy: "cache-lhr1234-LHR", body: "" });
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("sets cdn to Fastly when x-served-by starts with 'cache-'", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBe("Fastly");
  });
});

describe("domainSeoIntelligence — CDN detection: x-served-by NOT 'cache-' prefixed → cdn null", () => {
  beforeAll(() => {
    stubFetch200({ xServedBy: "production-server-1", body: "" });
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("does not set cdn to Fastly when x-served-by does NOT start with 'cache-'", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBeNull();
  });
});

describe("domainSeoIntelligence — CDN detection: CloudFront (x-amz-cf-id header present)", () => {
  beforeAll(() => {
    stubFetch200({ xAmzCfId: "AbCdEfGh123456", body: "" });
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("sets cdn to CloudFront when x-amz-cf-id is present", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBe("CloudFront");
  });
});

describe("domainSeoIntelligence — CDN detection: no CDN headers → cdn is null", () => {
  beforeAll(() => {
    stubFetch200({ body: "" }); // no cdn headers
    _setDnsResolverForTests(DNS_NXDOMAIN);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("sets cdn to null when no CDN headers are present", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(r.insights.infrastructure.cdn).toBeNull();
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────
//
// DNS is injected (fully-resolved fixture) and fetch is stubbed, so the snapshot
// is fully deterministic across all network environments.

describe("characterization: domain-seo-intelligence — locks current behavior, may include bugs", () => {
  beforeAll(() => {
    stubFetch200({
      server: "nginx",
      cfRay: "abc123-LHR",
      body: "<html><head><title>Test Domain</title></head></html>",
    });
    _setDnsResolverForTests(DNS_FULL);
  });
  afterAll(() => {
    restoreFetch();
    _restoreDnsResolver();
  });

  it("full output for reachable domain with fully-resolved DNS (injected fixtures)", async () => {
    const r = await domainSeoIntelligence("example.com");
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
