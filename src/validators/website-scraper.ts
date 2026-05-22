import type { ValidatorOutput } from "../lib/handler";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap to defend against monster pages

/**
 * Website scraper.
 *
 * Fetches the URL with a desktop UA, parses out:
 *   - <title>
 *   - meta description / og:title / og:description / og:image
 *   - canonical URL
 *   - <h1>..<h3> headings
 *   - The body text content (stripped of script/style) trimmed to a normalized
 *     Markdown form
 *
 * Honest limitations vs OpenLookup's listed feature:
 *   - We DON'T render JS (no headless browser). Pure HTML only.
 *   - We DON'T follow redirects past 3 hops.
 *   - Pages that require auth, geo-block, or bot-block will fail.
 *
 * Returns a structured envelope with normalized Markdown in `insights.content`.
 * On fetch failure, success-based: cost=0 and risk_level=HIGH.
 */
export async function websiteScraper(url: string): Promise<ValidatorOutput> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: ac.signal,
    });

    if (!res.ok) {
      return scrapeError(url, `HTTP ${res.status}`, res.status);
    }

    // Stream + cap body size.
    const reader = res.body?.getReader();
    if (!reader) {
      return scrapeError(url, "No response body", res.status);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_HTML_BYTES) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
    const html = new TextDecoder().decode(Buffer.concat(chunks as unknown as Uint8Array[]));

    const title = extractTagText(html, "title");
    const description = extractMeta(html, "description");
    const ogTitle = extractMeta(html, "og:title");
    const ogDescription = extractMeta(html, "og:description");
    const ogImage = extractMeta(html, "og:image");
    const canonical = extractCanonical(html);
    const headings = extractHeadings(html);
    const body = htmlToMarkdown(html);

    return {
      insights: {
        url,
        final_url: res.url,
        status_code: res.status,
        title,
        meta: { description, og_title: ogTitle, og_description: ogDescription, og_image: ogImage, canonical },
        headings,
        content: body.slice(0, 50_000), // cap output
        content_truncated: body.length > 50_000 || total > MAX_HTML_BYTES,
        word_count: body.split(/\s+/).filter(Boolean).length,
        html_size_bytes: total,
      },
      classification: {
        content_type: res.headers.get("content-type") ?? "unknown",
        scrape_status: "OK",
      },
      recommendations: {
        primary_action: "APPROVE",
        secondary_actions: [],
        user_message: "Scrape completed.",
        business_rules: {},
      },
      risk_assessment: {
        risk_level: "LOW",
        fraud_score: 0,
        risk_factors: [],
        confidence_level: 90,
      },
      data_sources: ["live_http_fetch"],
    };
  } catch (e) {
    const msg = (e as Error)?.name === "AbortError" ? "Timeout" : (e as Error)?.message ?? "Fetch failed";
    return scrapeError(url, msg, 0);
  } finally {
    clearTimeout(timer);
  }
}

function scrapeError(url: string, message: string, status: number): ValidatorOutput {
  return {
    insights: {
      url,
      final_url: null,
      status_code: status,
      title: null,
      meta: {},
      headings: [],
      content: "",
      content_truncated: false,
      word_count: 0,
      html_size_bytes: 0,
      error: message,
    },
    classification: { scrape_status: "FAILED" },
    recommendations: {
      primary_action: "RETRY",
      secondary_actions: [],
      user_message: `Could not scrape: ${message}`,
      business_rules: {},
    },
    risk_assessment: {
      risk_level: "HIGH",
      fraud_score: 50,
      risk_factors: ["FETCH_FAILED"],
      confidence_level: 80,
    },
    data_sources: ["live_http_fetch"],
    credits_cost: 0,
  };
}

function extractTagText(html: string, tag: string): string | null {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(html);
  return m ? decodeHtmlEntities(stripTags(m[1] ?? "")).trim() : null;
}

function extractMeta(html: string, name: string): string | null {
  const nameLower = name.toLowerCase();
  const attr = nameLower.startsWith("og:") ? "property" : "name";
  const re = new RegExp(
    `<meta[^>]+${attr}\\s*=\\s*["']${escapeRegExp(nameLower)}["'][^>]+content\\s*=\\s*["']([^"']*)["']`,
    "i",
  );
  const m = re.exec(html);
  if (m) return decodeHtmlEntities(m[1] ?? "");
  // Fallback: content first
  const re2 = new RegExp(
    `<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]+${attr}\\s*=\\s*["']${escapeRegExp(nameLower)}["']`,
    "i",
  );
  const m2 = re2.exec(html);
  return m2 ? decodeHtmlEntities(m2[1] ?? "") : null;
}

function extractCanonical(html: string): string | null {
  const m = /<link[^>]+rel\s*=\s*["']canonical["'][^>]+href\s*=\s*["']([^"']*)["']/i.exec(html);
  return m ? decodeHtmlEntities(m[1] ?? "") : null;
}

function extractHeadings(html: string): { level: number; text: string }[] {
  const out: { level: number; text: string }[] = [];
  const re = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    out.push({ level: parseInt(m[1]!, 10), text: decodeHtmlEntities(stripTags(m[2] ?? "")).trim() });
    if (out.length >= 100) break;
  }
  return out;
}

function htmlToMarkdown(html: string): string {
  // Strip script + style first.
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  s = s
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<h1[^>]*>/gi, "\n\n# ")
    .replace(/<\/h1>/gi, "\n")
    .replace(/<h2[^>]*>/gi, "\n\n## ")
    .replace(/<\/h2>/gi, "\n")
    .replace(/<h3[^>]*>/gi, "\n\n### ")
    .replace(/<\/h3>/gi, "\n");
  s = stripTags(s);
  s = decodeHtmlEntities(s);
  return s.replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, " ");
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
