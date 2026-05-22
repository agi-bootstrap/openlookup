import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { websiteContactsScraper } from "../../src/validators/website-contacts-scraper";
import { maskVolatile } from "../helpers/envelope";

// ─── Fetch stub infrastructure ─────────────────────────────────────────────────
//
// websiteContactsScraper calls websiteScraper(url) for up to 3 URLs (root,
// /contact, /about), AND — for social-URL extraction — a raw-HTML fetch per
// URL (websiteScraper's Markdown output drops <a href> attributes). Both go
// through globalThis.fetch.
//
// websiteScraper streams res.body via getReader(); the raw-HTML fetch reads
// res.text(). Our fake responses therefore implement BOTH body.getReader()
// and text(). We stub globalThis.fetch so no real network calls are made.
// Every suite restores the original fetch in afterAll.

const ORIGINAL_FETCH = globalThis.fetch;

function makeBodyReader(encoded: Uint8Array): ReadableStreamDefaultReader<Uint8Array> {
  let called = false;
  return {
    read: async () => {
      if (!called) {
        called = true;
        return { value: encoded, done: false };
      }
      return { value: undefined, done: true };
    },
    cancel: async () => {},
    releaseLock: () => {},
    closed: Promise.resolve(),
  } as unknown as ReadableStreamDefaultReader<Uint8Array>;
}

/** Build a fake Response that supports both streaming (getReader) and text(). */
function fakeResponse(opts: {
  ok: boolean;
  status: number;
  url: string;
  contentType?: string | null;
  html: string;
}): unknown {
  const { ok, status, url, contentType = "text/html; charset=utf-8", html } = opts;
  return {
    ok,
    status,
    url,
    headers: { get: (h: string) => (h === "content-type" ? contentType : null) },
    body: { getReader: () => makeBodyReader(new TextEncoder().encode(html)) },
    text: async () => html,
  };
}

function stubFetchWithHtml(html: string): void {
  globalThis.fetch = (async (_url: RequestInfo | URL) =>
    fakeResponse({
      ok: true,
      status: 200,
      url: String(_url),
      html,
    })) as unknown as typeof globalThis.fetch;
}

/** Returns a different HTML body per URL path to test multi-page aggregation.
 *  Keys are matched against the URL's pathname. Use "" or "/" for the root. */
function stubFetchPerPath(perPath: Record<string, string>): void {
  globalThis.fetch = (async (_url: RequestInfo | URL) => {
    const urlStr = String(_url);
    // Extract pathname (e.g., "" or "/contact" or "/about")
    let pathname = "";
    try {
      pathname = new URL(urlStr).pathname;
    } catch {
      pathname = "";
    }
    // Match by exact path; "/" and "" both map to the root key
    const rootKey = Object.keys(perPath).find((k) => k === "" || k === "/") ?? "__none__";
    const key = Object.keys(perPath).find((k) => {
      if (pathname === "/" || pathname === "") return k === "/" || k === "";
      return pathname === k;
    }) ?? "__default__";
    const html = (key === "__default__" ? perPath[rootKey] : perPath[key]) ?? "";
    return fakeResponse({ ok: true, status: 200, url: urlStr, contentType: "text/html", html });
  }) as unknown as typeof globalThis.fetch;
}

function stubFetchError(): void {
  globalThis.fetch = (async () => {
    throw new Error("ECONNREFUSED");
  }) as unknown as typeof globalThis.fetch;
}

function stubFetchNon2xx(status: number): void {
  globalThis.fetch = (async () =>
    fakeResponse({
      ok: false,
      status,
      url: "https://example.com/",
      contentType: null,
      html: "",
    })) as unknown as typeof globalThis.fetch;
}

function restoreFetch(): void {
  globalThis.fetch = ORIGINAL_FETCH;
}

// ─── Domain input normalisation ───────────────────────────────────────────────

describe("websiteContactsScraper — domain input cleaning", () => {
  beforeAll(() => stubFetchWithHtml("<html><body>nothing</body></html>"));
  afterAll(restoreFetch);

  it("strips https:// prefix from domain", async () => {
    const r = await websiteContactsScraper("https://example.com");
    expect(r.insights.domain).toBe("example.com");
  });
  it("strips http:// prefix from domain", async () => {
    const r = await websiteContactsScraper("http://example.com");
    expect(r.insights.domain).toBe("example.com");
  });
  it("lowercases the domain", async () => {
    const r = await websiteContactsScraper("EXAMPLE.COM");
    expect(r.insights.domain).toBe("example.com");
  });
  it("strips path from domain", async () => {
    const r = await websiteContactsScraper("example.com/some/path");
    expect(r.insights.domain).toBe("example.com");
  });
});

// ─── Static / invariant fields ────────────────────────────────────────────────

describe("websiteContactsScraper — static invariant fields", () => {
  beforeAll(() => stubFetchWithHtml("<html><body>nothing</body></html>"));
  afterAll(restoreFetch);

  it("always fetches exactly 3 pages (root, /contact, /about)", async () => {
    const r = await websiteContactsScraper("example.com");
    expect(r.insights.pages_fetched).toBe(3);
  });
  it("always sets confidence_level to 80", async () => {
    const r = await websiteContactsScraper("example.com");
    expect(r.risk_assessment.confidence_level).toBe(80);
  });
  it("always includes live_http_fetch and regex_extraction as data_sources", async () => {
    const r = await websiteContactsScraper("example.com");
    expect(r.data_sources).toEqual(["live_http_fetch", "regex_extraction"]);
  });
  it("always returns empty secondary_actions", async () => {
    const r = await websiteContactsScraper("example.com");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("always returns empty business_rules", async () => {
    const r = await websiteContactsScraper("example.com");
    expect(r.recommendations.business_rules).toEqual({});
  });
  it("always sets fraud_score to 0", async () => {
    const r = await websiteContactsScraper("example.com");
    expect(r.risk_assessment.fraud_score).toBe(0);
  });
});

// ─── Branch: contacts found (emails + phones + socials) ──────────────────────

// Realistic page HTML: emails/phones in body text, social links as <a href>
// attributes (the normal real-world shape). Social-URL extraction scans the
// raw HTML, so href-borne URLs are picked up.
const HTML_WITH_CONTACTS = `<html><body>
  <p>Contact us at hello@example.com or sales@example.com</p>
  <p>Call: +1 (800) 555-1234</p>
  <footer>
    <a href="https://twitter.com/exampleco">Twitter</a>
    <a href="https://linkedin.com/company/example">LinkedIn</a>
    <a href="https://github.com/example-org">GitHub</a>
  </footer>
</body></html>`;

describe("websiteContactsScraper — contacts found: emails, phones, socials extracted", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  beforeAll(async () => {
    stubFetchWithHtml(HTML_WITH_CONTACTS);
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("extracts email addresses from page content", () => {
    expect(r.insights.contacts.emails).toContain("hello@example.com");
    expect(r.insights.contacts.emails).toContain("sales@example.com");
  });
  it("extracts the exact phone number from page content", () => {
    expect(r.insights.contacts.phones).toEqual(["+1 (800) 555-1234"]);
  });
  it("extracts Twitter social profile URL", () => {
    const socials = r.insights.contacts.social_profiles as Array<{ platform: string; url: string }>;
    expect(socials.some((s) => s.platform === "twitter" && s.url.includes("twitter.com"))).toBe(true);
  });
  it("extracts LinkedIn social profile URL", () => {
    const socials = r.insights.contacts.social_profiles as Array<{ platform: string; url: string }>;
    expect(socials.some((s) => s.platform === "linkedin" && s.url.includes("linkedin.com"))).toBe(true);
  });
  it("extracts GitHub social profile URL", () => {
    const socials = r.insights.contacts.social_profiles as Array<{ platform: string; url: string }>;
    expect(socials.some((s) => s.platform === "github" && s.url.includes("github.com"))).toBe(true);
  });
  it("sets scrape_status to OK when at least one page succeeded", () => {
    expect(r.classification.scrape_status).toBe("OK");
  });
  it("recommends APPROVE when contacts are found", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("sets risk_level to LOW when pages are successful", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("sets risk_factors to empty array when pages are successful", () => {
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
  it("sets credits_cost to 1 when contacts are found", () => {
    expect(r.credits_cost).toBe(1);
  });
  it("sets pages_successful to 3 when all pages return 200", () => {
    expect(r.insights.pages_successful).toBe(3);
  });
  it("user_message mentions extracted email and phone counts", () => {
    const msg = r.recommendations.user_message as string;
    expect(msg).toMatch(/Extracted \d+ emails, \d+ phones, \d+ social profiles/);
  });
});

// ─── Branch: contact_density HIGH when 5+ contacts ───────────────────────────

describe("websiteContactsScraper — contact_density HIGH when emails+phones >= 5", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  const HTML_MANY_CONTACTS = `<html><body>
    <p>a1@example.com b2@example.com c3@example.com d4@example.com e5@example.com</p>
  </body></html>`;

  beforeAll(async () => {
    stubFetchWithHtml(HTML_MANY_CONTACTS);
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("classifies contact_density as HIGH when emails+phones count is >= 5", () => {
    expect(r.classification.contact_density).toBe("HIGH");
  });
});

// ─── Branch: contact_density LOW when 1-4 contacts ───────────────────────────

describe("websiteContactsScraper — contact_density LOW when 1 to 4 total contacts", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  const HTML_FEW_CONTACTS = `<html><body>
    <p>contact@example.com</p>
  </body></html>`;

  beforeAll(async () => {
    stubFetchWithHtml(HTML_FEW_CONTACTS);
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("classifies contact_density as LOW when only 1-4 emails+phones found", () => {
    expect(r.classification.contact_density).toBe("LOW");
  });
  it("sets credits_cost to 1 when at least one contact found", () => {
    expect(r.credits_cost).toBe(1);
  });
});

// ─── Branch: no contacts found ───────────────────────────────────────────────

describe("websiteContactsScraper — no contacts found on any page", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  beforeAll(async () => {
    stubFetchWithHtml("<html><body><p>No contact information here.</p></body></html>");
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("sets contacts.emails to empty array", () => {
    expect(r.insights.contacts.emails).toEqual([]);
  });
  it("sets contacts.phones to empty array", () => {
    expect(r.insights.contacts.phones).toEqual([]);
  });
  it("sets contacts.social_profiles to empty array", () => {
    expect(r.insights.contacts.social_profiles).toEqual([]);
  });
  it("classifies contact_density as NONE when no contacts found", () => {
    expect(r.classification.contact_density).toBe("NONE");
  });
  it("recommends RETRY when no contacts found", () => {
    expect(r.recommendations.primary_action).toBe("RETRY");
  });
  it("sets user_message to the 'no contacts' message", () => {
    expect(r.recommendations.user_message).toBe(
      "No contacts found on standard contact pages.",
    );
  });
  it("sets credits_cost to 0 when no contacts found", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("scrape_status is OK (pages responded, just no contacts)", () => {
    expect(r.classification.scrape_status).toBe("OK");
  });
  it("risk_level is LOW (pages are reachable)", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("risk_factors is empty when pages responded", () => {
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
});

// ─── Branch: all fetch requests fail (pagesOk = 0) ───────────────────────────

describe("websiteContactsScraper — all fetches fail (connection error) → FAILED", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  beforeAll(async () => {
    stubFetchError();
    r = await websiteContactsScraper("dead.example.com");
  });
  afterAll(restoreFetch);

  it("sets scrape_status to FAILED when all pages fail", () => {
    expect(r.classification.scrape_status).toBe("FAILED");
  });
  it("sets pages_fetched to 3", () => {
    expect(r.insights.pages_fetched).toBe(3);
  });
  it("sets pages_successful to 0", () => {
    expect(r.insights.pages_successful).toBe(0);
  });
  it("sets risk_level to MEDIUM when no pages responded", () => {
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
  });
  it("includes NO_RESPONSE_FROM_DOMAIN in risk_factors", () => {
    expect(r.risk_assessment.risk_factors).toContain("NO_RESPONSE_FROM_DOMAIN");
  });
  it("sets contacts.emails to empty array", () => {
    expect(r.insights.contacts.emails).toEqual([]);
  });
  it("sets contacts.phones to empty array", () => {
    expect(r.insights.contacts.phones).toEqual([]);
  });
  it("sets contacts.social_profiles to empty array", () => {
    expect(r.insights.contacts.social_profiles).toEqual([]);
  });
  it("recommends RETRY when all pages fail", () => {
    expect(r.recommendations.primary_action).toBe("RETRY");
  });
  it("sets credits_cost to 0 when no contacts found", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("classifies contact_density as NONE", () => {
    expect(r.classification.contact_density).toBe("NONE");
  });
});

// ─── Branch: all fetches return HTTP 4xx → pagesOk = 0 ───────────────────────

describe("websiteContactsScraper — all pages return HTTP 403 → scrape_status FAILED", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  beforeAll(async () => {
    stubFetchNon2xx(403);
    r = await websiteContactsScraper("blocked.example.com");
  });
  afterAll(restoreFetch);

  it("sets scrape_status to FAILED when all pages return 4xx", () => {
    expect(r.classification.scrape_status).toBe("FAILED");
  });
  it("sets pages_successful to 0", () => {
    expect(r.insights.pages_successful).toBe(0);
  });
  it("sets risk_level to MEDIUM", () => {
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
  });
  it("includes NO_RESPONSE_FROM_DOMAIN in risk_factors", () => {
    expect(r.risk_assessment.risk_factors).toContain("NO_RESPONSE_FROM_DOMAIN");
  });
});

// ─── Branch: multi-page aggregation (different content per path) ──────────────

describe("websiteContactsScraper — emails aggregated across root + /contact + /about", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  beforeAll(async () => {
    // Root URL ("https://example.com") has an empty pathname "". Use "" as key.
    stubFetchPerPath({
      "": "<html><body><p>root@example.com</p></body></html>",
      "/contact": "<html><body><p>contact@example.com</p></body></html>",
      "/about": "<html><body><p>about@example.com</p></body></html>",
    });
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("aggregates unique emails from all 3 pages", () => {
    const emails = r.insights.contacts.emails as string[];
    expect(emails).toContain("root@example.com");
    expect(emails).toContain("contact@example.com");
    expect(emails).toContain("about@example.com");
  });
  it("sets pages_successful to 3 when all pages return 200", () => {
    expect(r.insights.pages_successful).toBe(3);
  });
});

// ─── Branch: email de-duplication across pages ───────────────────────────────

describe("websiteContactsScraper — identical email on all 3 pages is de-duplicated", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  beforeAll(async () => {
    // Same email served from root, /contact, and /about.
    stubFetchWithHtml("<html><body><p>dupe@example.com</p></body></html>");
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("includes the email exactly once despite appearing on all 3 pages", () => {
    const emails = r.insights.contacts.emails as string[];
    expect(emails.filter((e) => e === "dupe@example.com")).toHaveLength(1);
  });
  it("sets the emails list to exactly the single de-duplicated address", () => {
    expect(r.insights.contacts.emails).toEqual(["dupe@example.com"]);
  });
});

// ─── Email noise filter: skip asset-domain emails ────────────────────────────

describe("websiteContactsScraper — email noise filter: .png/.js extensions skipped", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  // The source skips emails ending in .png, .js, .css, etc.
  const HTML_NOISE = `<html><body>
    <p>real@example.com</p>
    <p>icon@assets.png</p>
    <p>bundle@cdn.js</p>
    <p>style@res.css</p>
  </body></html>`;

  beforeAll(async () => {
    stubFetchWithHtml(HTML_NOISE);
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("keeps real emails that don't end in asset extensions", () => {
    expect(r.insights.contacts.emails).toContain("real@example.com");
  });
  it("filters out emails ending in .png (CDN/asset noise)", () => {
    expect(r.insights.contacts.emails).not.toContain("icon@assets.png");
  });
  it("filters out emails ending in .js", () => {
    expect(r.insights.contacts.emails).not.toContain("bundle@cdn.js");
  });
  it("filters out emails ending in .css", () => {
    expect(r.insights.contacts.emails).not.toContain("style@res.css");
  });
});

// ─── Social profiles: all supported platforms detected ────────────────────────

describe("websiteContactsScraper — all 6 social platform patterns", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  // Realistic real-world HTML: social URLs live in <a href> attributes with
  // human-readable link text. Extraction scans the raw HTML.
  const HTML_ALL_SOCIALS = `<html><body><footer>
    <a href="https://twitter.com/acme_co">Twitter</a>
    <a href="https://linkedin.com/company/acme">LinkedIn</a>
    <a href="https://facebook.com/acmepage">Facebook</a>
    <a href="https://instagram.com/acme.ig">Instagram</a>
    <a href="https://github.com/acme-org">GitHub</a>
    <a href="https://youtube.com/c/AcmeChannel">YouTube</a>
  </footer></body></html>`;

  beforeAll(async () => {
    stubFetchWithHtml(HTML_ALL_SOCIALS);
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  const platforms = ["twitter", "linkedin", "facebook", "instagram", "github", "youtube"];

  for (const platform of platforms) {
    it(`extracts ${platform} social profile URL`, () => {
      const socials = r.insights.contacts.social_profiles as Array<{ platform: string; url: string }>;
      expect(socials.some((s) => s.platform === platform)).toBe(true);
    });
  }
});

// ─── Social URLs in href attributes (real-world HTML) ────────────────────────
//
// Regression test for the social-URL extraction bug: in real web pages, social
// links almost always appear as <a href="https://twitter.com/...">Text</a> —
// the URL is in the href attribute, NOT in the visible link text. Extraction
// must scan the raw HTML (which carries href attributes), not only the
// tag-stripped Markdown text. See docs/TEST_FINDINGS.md Finding 2.

describe("websiteContactsScraper — social URLs in <a href> attributes are extracted", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  // URLs appear ONLY inside href attributes; link text is plain words.
  const HTML_HREF_SOCIALS = `<html><body><footer class="social-links">
    <a href="https://twitter.com/acmecorp" aria-label="Twitter">Follow us on Twitter</a>
    <a href="https://www.linkedin.com/company/acme-corp">Connect on LinkedIn</a>
    <a href="https://github.com/acme">Our open source</a>
  </footer></body></html>`;

  beforeAll(async () => {
    stubFetchWithHtml(HTML_HREF_SOCIALS);
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("extracts the Twitter URL from the href attribute", () => {
    const socials = r.insights.contacts.social_profiles as Array<{ platform: string; url: string }>;
    expect(socials).toContainEqual({
      platform: "twitter",
      url: "https://twitter.com/acmecorp",
    });
  });
  it("extracts the LinkedIn URL from the href attribute", () => {
    const socials = r.insights.contacts.social_profiles as Array<{ platform: string; url: string }>;
    expect(socials).toContainEqual({
      platform: "linkedin",
      url: "https://www.linkedin.com/company/acme-corp",
    });
  });
  it("extracts the GitHub URL from the href attribute", () => {
    const socials = r.insights.contacts.social_profiles as Array<{ platform: string; url: string }>;
    expect(socials).toContainEqual({
      platform: "github",
      url: "https://github.com/acme",
    });
  });
  it("recommends APPROVE since social contacts were found", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("sets credits_cost to 1 since social contacts were found", () => {
    expect(r.credits_cost).toBe(1);
  });
});

// ─── Phone extraction: digit length validation ────────────────────────────────

describe("websiteContactsScraper — phone numbers: only digits 7-15 accepted", () => {
  let r: Awaited<ReturnType<typeof websiteContactsScraper>>;

  // A valid 11-digit number, plus a too-short "12 345" sequence that the
  // 7-digit minimum must exclude.
  const HTML_PHONES = `<html><body>
    <p>Call us: +1 (800) 555-6789</p>
    <p>Short: 12 345</p>
  </body></html>`;

  beforeAll(async () => {
    stubFetchWithHtml(HTML_PHONES);
    r = await websiteContactsScraper("example.com");
  });
  afterAll(restoreFetch);

  it("extracts the valid 11-digit phone number", () => {
    expect(r.insights.contacts.phones).toEqual(["+1 (800) 555-6789"]);
  });
  it("excludes the too-short '12 345' sequence (fewer than 7 digits)", () => {
    expect(r.insights.contacts.phones).not.toContain("12 345");
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: website-contacts-scraper — locks current behavior, may include bugs", () => {
  beforeAll(() => stubFetchWithHtml(HTML_WITH_CONTACTS));
  afterAll(restoreFetch);

  it("full output for domain with emails, phones, and socials (injected fixture)", async () => {
    const r = await websiteContactsScraper("example.com");
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
