import { Hono } from "hono";

/**
 * Public SEO routes — sitemap.xml + robots.txt.
 *
 * Absolute URLs are derived from PUBLIC_HOST (preferred) or the request's
 * Host + protocol. This lets the same binary serve the right host whether
 * it's on a local dev domain, a staging URL, or production — no rebuild.
 *
 * Listed pages: the marketing homepage and the three free public tools that
 * back the OpenLookup top-of-funnel (see 1lookup-market-research/tier-1-
 * execution-plan.md Phase 3).
 */
export const sitemapRoute = new Hono();

const PUBLIC_PATHS = [
  "/",
  "/tools/validate-phone",
  "/tools/check-email",
  "/tools/lookup-ip",
] as const;

function baseUrl(host: string, proto: string): string {
  const env = process.env.PUBLIC_HOST?.replace(/\/+$/, "");
  if (env) return env;
  return `${proto}://${host}`;
}

sitemapRoute.get("/sitemap.xml", (c) => {
  const host = c.req.header("host") ?? "localhost:3000";
  const proto = c.req.header("x-forwarded-proto") ?? "http";
  const base = baseUrl(host, proto);
  const today = new Date().toISOString().slice(0, 10);
  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    PUBLIC_PATHS.map(
      (p) =>
        `  <url>\n    <loc>${base}${p}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${p === "/" ? "1.0" : "0.8"}</priority>\n  </url>`,
    ).join("\n") +
    `\n</urlset>\n`;
  return c.body(body, 200, { "content-type": "application/xml; charset=utf-8" });
});

sitemapRoute.get("/robots.txt", (c) => {
  const host = c.req.header("host") ?? "localhost:3000";
  const proto = c.req.header("x-forwarded-proto") ?? "http";
  const base = baseUrl(host, proto);
  const body =
    `User-agent: *\nAllow: /\n\n` +
    `# Authenticated and dashboard surfaces are not indexed:\n` +
    `Disallow: /dashboard\nDisallow: /api-keys\nDisallow: /lookups-history\nDisallow: /account\n\n` +
    `Sitemap: ${base}/sitemap.xml\n`;
  return c.body(body, 200, { "content-type": "text/plain; charset=utf-8" });
});
