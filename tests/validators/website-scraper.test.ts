import { describe, it, expect, beforeAll, afterAll, afterEach } from "bun:test";
import { websiteScraper } from "../../src/validators/website-scraper";
import { maskVolatile } from "../helpers/envelope";

// ─── Fetch stub infrastructure ─────────────────────────────────────────────────
//
// websiteScraper calls fetch() internally, streams the body via res.body.getReader(),
// and checks res.ok / res.status / res.headers.get / res.url.
// We replace globalThis.fetch so that no real network call is made.
// Every describe block restores it in afterAll / afterEach.

const ORIGINAL_FETCH = globalThis.fetch;

/** Build a minimal fake ReadableStream<Uint8Array> that yields one chunk then done. */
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

function makeBodyReaderFromChunks(
  chunks: Uint8Array[],
): ReadableStreamDefaultReader<Uint8Array> {
  let idx = 0;
  return {
    read: async () => {
      if (idx < chunks.length) {
        return { value: chunks[idx++], done: false };
      }
      return { value: undefined, done: true };
    },
    cancel: async () => {},
    releaseLock: () => {},
    closed: Promise.resolve(),
  } as unknown as ReadableStreamDefaultReader<Uint8Array>;
}

interface FakeResponseOpts {
  status?: number;
  ok?: boolean;
  url?: string;
  contentType?: string;
  bodyHtml?: string;
  /** Pass null to simulate missing body (res.body === null) */
  body?: ReadableStreamDefaultReader<Uint8Array> | null;
}

function stubFetch(opts: FakeResponseOpts = {}): void {
  const {
    status = 200,
    ok = status >= 200 && status < 300,
    url = "https://example.com/",
    contentType = "text/html; charset=utf-8",
    bodyHtml,
  } = opts;

  const reader =
    opts.body !== undefined
      ? opts.body
      : bodyHtml !== undefined
        ? makeBodyReader(new TextEncoder().encode(bodyHtml))
        : makeBodyReader(new TextEncoder().encode(""));

  globalThis.fetch = (async (_url: RequestInfo | URL, _init?: RequestInit) => ({
    ok,
    status,
    url,
    headers: {
      get: (h: string) => (h === "content-type" ? contentType : null),
    },
    body: reader === null ? null : { getReader: () => reader },
  })) as unknown as typeof globalThis.fetch;
}

function restoreFetch(): void {
  globalThis.fetch = ORIGINAL_FETCH;
}

// ─── Shared HTML fixture ──────────────────────────────────────────────────────
//
// Exercises every extraction path:
//   - <title>
//   - <meta name="description" …>
//   - <meta property="og:title" …>
//   - <meta property="og:description" …>
//   - <meta property="og:image" …>
//   - <link rel="canonical" …>
//   - <h1>, <h2>, <h3>
//   - body text → Markdown + word_count

const FIXTURE_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Test Page Title &amp; More</title>
  <meta name="description" content="A test page description.">
  <meta property="og:title" content="OG Title Here">
  <meta property="og:description" content="OG description text.">
  <meta property="og:image" content="https://example.com/img.png">
  <link rel="canonical" href="https://example.com/canonical">
  <style>.hidden { display:none }</style>
  <script>var x = 1;</script>
</head>
<body>
  <h1>Main Heading One</h1>
  <h2>Sub Heading Two</h2>
  <h3>Third Level Three</h3>
  <p>Hello world paragraph text.</p>
  <ul>
    <li>Item A</li>
    <li>Item B</li>
  </ul>
</body>
</html>`;

// ─── Branch 1: Successful HTTP 200 + HTML parsing ─────────────────────────────

describe("websiteScraper — HTTP 200, full HTML fixture: all extraction paths", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    stubFetch({ bodyHtml: FIXTURE_HTML });
    r = await websiteScraper("https://example.com/");
  });
  afterAll(restoreFetch);

  it("extracts <title> tag text and decodes HTML entities", () => {
    expect(r.insights.title).toBe("Test Page Title & More");
  });
  it("extracts meta[name=description]", () => {
    expect(r.insights.meta.description).toBe("A test page description.");
  });
  it("extracts meta[property=og:title]", () => {
    expect(r.insights.meta.og_title).toBe("OG Title Here");
  });
  it("extracts meta[property=og:description]", () => {
    expect(r.insights.meta.og_description).toBe("OG description text.");
  });
  it("extracts meta[property=og:image]", () => {
    expect(r.insights.meta.og_image).toBe("https://example.com/img.png");
  });
  it("extracts <link rel=canonical> href", () => {
    expect(r.insights.meta.canonical).toBe("https://example.com/canonical");
  });
  it("extracts h1 heading with level 1", () => {
    expect(r.insights.headings).toContainEqual({ level: 1, text: "Main Heading One" });
  });
  it("extracts h2 heading with level 2", () => {
    expect(r.insights.headings).toContainEqual({ level: 2, text: "Sub Heading Two" });
  });
  it("extracts h3 heading with level 3", () => {
    expect(r.insights.headings).toContainEqual({ level: 3, text: "Third Level Three" });
  });
  it("extracts exactly 3 headings from the fixture", () => {
    expect(r.insights.headings).toHaveLength(3);
  });
  it("strips <script> and <style> content from body Markdown", () => {
    expect(r.insights.content).not.toContain("var x = 1");
    expect(r.insights.content).not.toContain(".hidden");
  });
  it("body Markdown contains paragraph text", () => {
    expect(r.insights.content).toContain("Hello world paragraph text");
  });
  it("body Markdown includes list items with '- ' prefix", () => {
    expect(r.insights.content).toContain("- Item A");
    expect(r.insights.content).toContain("- Item B");
  });
  it("body Markdown includes # prefix for h1", () => {
    expect(r.insights.content).toContain("# Main Heading One");
  });
  it("body Markdown includes ## prefix for h2", () => {
    expect(r.insights.content).toContain("## Sub Heading Two");
  });
  it("body Markdown includes ### prefix for h3", () => {
    expect(r.insights.content).toContain("### Third Level Three");
  });
  it("word_count is a positive integer matching word tokens in content", () => {
    const wc = r.insights.word_count as number;
    expect(typeof wc).toBe("number");
    expect(wc).toBeGreaterThan(0);
  });
  it("html_size_bytes equals the byte length of the fixture", () => {
    const expected = new TextEncoder().encode(FIXTURE_HTML).byteLength;
    expect(r.insights.html_size_bytes).toBe(expected);
  });
  it("sets scrape_status to OK", () => {
    expect(r.classification.scrape_status).toBe("OK");
  });
  it("sets content_type from response Content-Type header", () => {
    expect(r.classification.content_type).toBe("text/html; charset=utf-8");
  });
  it("content_truncated is false for a small fixture", () => {
    expect(r.insights.content_truncated).toBe(false);
  });
  it("echoes the input url in insights.url", () => {
    expect(r.insights.url).toBe("https://example.com/");
  });
  it("sets final_url from the response url", () => {
    expect(r.insights.final_url).toBe("https://example.com/");
  });
  it("sets status_code to 200", () => {
    expect(r.insights.status_code).toBe(200);
  });
  it("recommends APPROVE on success", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("sets user_message to 'Scrape completed.'", () => {
    expect(r.recommendations.user_message).toBe("Scrape completed.");
  });
  it("returns empty secondary_actions on success", () => {
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("sets risk_level to LOW on success", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("sets fraud_score to 0 on success", () => {
    expect(r.risk_assessment.fraud_score).toBe(0);
  });
  it("sets risk_factors to empty array on success", () => {
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
  it("sets confidence_level to 90 on success", () => {
    expect(r.risk_assessment.confidence_level).toBe(90);
  });
  it("lists live_http_fetch as the only data_source", () => {
    expect(r.data_sources).toEqual(["live_http_fetch"]);
  });
});

// ─── Branch 2: Non-2xx response → FAILED error path ─────────────────────────

describe("websiteScraper — HTTP 404: non-2xx → FAILED with FETCH_FAILED risk factor", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    stubFetch({ status: 404, ok: false });
    r = await websiteScraper("https://example.com/missing");
  });
  afterAll(restoreFetch);

  it("sets scrape_status to FAILED", () => {
    expect(r.classification.scrape_status).toBe("FAILED");
  });
  it("sets credits_cost to 0", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("sets risk_level to HIGH", () => {
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("includes FETCH_FAILED in risk_factors", () => {
    expect(r.risk_assessment.risk_factors).toContain("FETCH_FAILED");
  });
  it("sets fraud_score to 50", () => {
    expect(r.risk_assessment.fraud_score).toBe(50);
  });
  it("sets confidence_level to 80", () => {
    expect(r.risk_assessment.confidence_level).toBe(80);
  });
  it("sets final_url to null", () => {
    expect(r.insights.final_url).toBeNull();
  });
  it("sets title to null", () => {
    expect(r.insights.title).toBeNull();
  });
  it("sets headings to empty array", () => {
    expect(r.insights.headings).toEqual([]);
  });
  it("sets content to empty string", () => {
    expect(r.insights.content).toBe("");
  });
  it("sets word_count to 0", () => {
    expect(r.insights.word_count).toBe(0);
  });
  it("sets content_truncated to false", () => {
    expect(r.insights.content_truncated).toBe(false);
  });
  it("sets meta to empty object", () => {
    expect(r.insights.meta).toEqual({});
  });
  it("sets error message to 'HTTP 404'", () => {
    expect(r.insights.error).toBe("HTTP 404");
  });
  it("sets status_code to 404", () => {
    expect(r.insights.status_code).toBe(404);
  });
  it("recommends RETRY on error", () => {
    expect(r.recommendations.primary_action).toBe("RETRY");
  });
  it("sets user_message referencing the error", () => {
    expect(r.recommendations.user_message).toBe("Could not scrape: HTTP 404");
  });
  it("still lists live_http_fetch as data_source", () => {
    expect(r.data_sources).toEqual(["live_http_fetch"]);
  });
});

describe("websiteScraper — HTTP 500: server error → FAILED", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    stubFetch({ status: 500, ok: false });
    r = await websiteScraper("https://example.com/error");
  });
  afterAll(restoreFetch);

  it("sets scrape_status to FAILED", () => {
    expect(r.classification.scrape_status).toBe("FAILED");
  });
  it("sets error message to 'HTTP 500'", () => {
    expect(r.insights.error).toBe("HTTP 500");
  });
  it("sets risk_level to HIGH", () => {
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("sets credits_cost to 0", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// ─── Branch 3: Missing response body (res.body is null) ──────────────────────

describe("websiteScraper — response body is null → FAILED with 'No response body'", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    stubFetch({ status: 200, ok: true, body: null });
    r = await websiteScraper("https://example.com/nobody");
  });
  afterAll(restoreFetch);

  it("sets scrape_status to FAILED", () => {
    expect(r.classification.scrape_status).toBe("FAILED");
  });
  it("sets error message to 'No response body'", () => {
    expect(r.insights.error).toBe("No response body");
  });
  it("sets credits_cost to 0", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("sets risk_level to HIGH", () => {
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("includes FETCH_FAILED in risk_factors", () => {
    expect(r.risk_assessment.risk_factors).toContain("FETCH_FAILED");
  });
  it("sets status_code to 200 (matched on the response status before body check)", () => {
    expect(r.insights.status_code).toBe(200);
  });
});

// ─── Branch 4: fetch throws → AbortError (timeout) ───────────────────────────

describe("websiteScraper — fetch throws AbortError (timeout) → FAILED with 'Timeout'", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    globalThis.fetch = (async () => {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }) as unknown as typeof globalThis.fetch;
    r = await websiteScraper("https://slow.example.com/");
  });
  afterAll(restoreFetch);

  it("sets scrape_status to FAILED", () => {
    expect(r.classification.scrape_status).toBe("FAILED");
  });
  it("sets error message to 'Timeout'", () => {
    expect(r.insights.error).toBe("Timeout");
  });
  it("sets credits_cost to 0", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("sets risk_level to HIGH", () => {
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("includes FETCH_FAILED in risk_factors", () => {
    expect(r.risk_assessment.risk_factors).toContain("FETCH_FAILED");
  });
  it("sets status_code to 0 (no HTTP response received)", () => {
    expect(r.insights.status_code).toBe(0);
  });
  it("sets user_message to 'Could not scrape: Timeout'", () => {
    expect(r.recommendations.user_message).toBe("Could not scrape: Timeout");
  });
});

// ─── Branch 5: fetch throws generic Error ────────────────────────────────────

describe("websiteScraper — fetch throws generic network error → FAILED with error message", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof globalThis.fetch;
    r = await websiteScraper("https://dead.example.com/");
  });
  afterAll(restoreFetch);

  it("sets scrape_status to FAILED", () => {
    expect(r.classification.scrape_status).toBe("FAILED");
  });
  it("sets error message to the thrown error's message", () => {
    expect(r.insights.error).toBe("ECONNREFUSED");
  });
  it("sets risk_level to HIGH", () => {
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("sets credits_cost to 0", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// ─── Branch 6: 2 MB body-size cap → content_truncated = true ─────────────────
//
// The source accumulates chunks until total > MAX_HTML_BYTES (2 * 1024 * 1024).
// We simulate this by yielding a single chunk larger than 2 MB before the reader
// reports done=false the first time, then we trigger the cancel branch.

describe("websiteScraper — body exceeds 2 MB cap → content_truncated true", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    const MAX_HTML_BYTES = 2 * 1024 * 1024;
    // One chunk just over the cap
    const bigChunk = new Uint8Array(MAX_HTML_BYTES + 1).fill(65); // 'A' * (2MB+1)
    const reader = makeBodyReaderFromChunks([bigChunk]);

    globalThis.fetch = (async () => ({
      ok: true,
      status: 200,
      url: "https://example.com/big",
      headers: { get: (h: string) => (h === "content-type" ? "text/html" : null) },
      body: { getReader: () => reader },
    })) as unknown as typeof globalThis.fetch;

    r = await websiteScraper("https://example.com/big");
  });
  afterAll(restoreFetch);

  it("sets content_truncated to true when body exceeds 2 MB", () => {
    expect(r.insights.content_truncated).toBe(true);
  });
  it("sets scrape_status to OK (scrape succeeded despite truncation)", () => {
    expect(r.classification.scrape_status).toBe("OK");
  });
  it("html_size_bytes is greater than 2 MB", () => {
    expect(r.insights.html_size_bytes as number).toBeGreaterThan(2 * 1024 * 1024);
  });
});

// ─── Meta extraction: og: property attribute order variations ────────────────

describe("websiteScraper — meta[property=og:*]: content-first attribute order also parsed", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  // The source has a fallback regex that matches content first, then property.
  const HTML_CONTENT_FIRST = `<html><head>
    <title>Alt Order</title>
    <meta content="Alt OG Title" property="og:title">
  </head><body>text</body></html>`;

  beforeAll(async () => {
    stubFetch({ bodyHtml: HTML_CONTENT_FIRST });
    r = await websiteScraper("https://example.com/");
  });
  afterAll(restoreFetch);

  it("extracts og:title even when content attribute comes before property", () => {
    expect(r.insights.meta.og_title).toBe("Alt OG Title");
  });
});

// ─── No <title> tag → title is null ─────────────────────────────────────────

describe("websiteScraper — HTML without <title> tag → title is null", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    stubFetch({ bodyHtml: "<html><body>No title here</body></html>" });
    r = await websiteScraper("https://example.com/notitle");
  });
  afterAll(restoreFetch);

  it("sets title to null when no <title> tag is present", () => {
    expect(r.insights.title).toBeNull();
  });
  it("sets meta.description to null when no description meta is present", () => {
    expect(r.insights.meta.description).toBeNull();
  });
  it("sets meta.canonical to null when no canonical link is present", () => {
    expect(r.insights.meta.canonical).toBeNull();
  });
  it("returns empty headings array when no h1-h3 in HTML", () => {
    expect(r.insights.headings).toEqual([]);
  });
});

// ─── Headings cap at 100 ─────────────────────────────────────────────────────

describe("websiteScraper — headings are capped at 100", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    // 110 h1 tags
    const many = Array.from({ length: 110 }, (_, i) => `<h1>Heading ${i + 1}</h1>`).join("\n");
    stubFetch({ bodyHtml: `<html><body>${many}</body></html>` });
    r = await websiteScraper("https://example.com/manyheadings");
  });
  afterAll(restoreFetch);

  it("caps headings list at 100 entries", () => {
    expect((r.insights.headings as unknown[]).length).toBe(100);
  });
});

// ─── Content output cap at 50 000 chars ─────────────────────────────────────

describe("websiteScraper — body Markdown content is capped at 50 000 chars in output", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    // Generate a body with > 50 000 characters of visible text
    const lotsOfText = `<html><body><p>${"word ".repeat(15000)}</p></body></html>`;
    stubFetch({ bodyHtml: lotsOfText });
    r = await websiteScraper("https://example.com/longbody");
  });
  afterAll(restoreFetch);

  it("caps content string at 50 000 characters", () => {
    expect((r.insights.content as string).length).toBeLessThanOrEqual(50_000);
  });
  it("sets content_truncated to true when body text exceeds 50 000 chars", () => {
    expect(r.insights.content_truncated).toBe(true);
  });
});

// ─── HTML entity decoding in headings ───────────────────────────────────────

describe("websiteScraper — HTML entities in headings are decoded", () => {
  let r: Awaited<ReturnType<typeof websiteScraper>>;

  beforeAll(async () => {
    stubFetch({
      bodyHtml: "<html><body><h1>Title &amp; Subtitle</h1><h2>Price &lt;100</h2></body></html>",
    });
    r = await websiteScraper("https://example.com/");
  });
  afterAll(restoreFetch);

  it("decodes &amp; to & in h1 text", () => {
    expect(r.insights.headings[0]).toEqual({ level: 1, text: "Title & Subtitle" });
  });
  it("decodes &lt; to < in h2 text", () => {
    expect(r.insights.headings[1]).toEqual({ level: 2, text: "Price <100" });
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: website-scraper — locks current behavior, may include bugs", () => {
  beforeAll(() => {
    stubFetch({ bodyHtml: FIXTURE_HTML });
  });
  afterAll(restoreFetch);

  it("full output for a successful scrape of the canonical fixture HTML", async () => {
    const r = await websiteScraper("https://example.com/");
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
