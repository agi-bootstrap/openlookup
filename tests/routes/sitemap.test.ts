process.env.DB_PATH = ":memory:";

import { describe, it, expect, afterEach } from "bun:test";
import { app } from "../../src/server";

afterEach(() => {
  delete process.env.PUBLIC_HOST;
});

describe("GET /sitemap.xml", () => {
  it("returns XML 200 listing the marketing homepage and the 3 free tools", async () => {
    const res = await app.request("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const body = await res.text();
    expect(body).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(body).toContain("<urlset");
    expect(body).toContain("/tools/validate-phone</loc>");
    expect(body).toContain("/tools/check-email</loc>");
    expect(body).toContain("/tools/lookup-ip</loc>");
    expect(body).toContain("</urlset>");
  });

  it("uses the request Host header for absolute URLs by default", async () => {
    const res = await app.request("/sitemap.xml", {
      headers: { Host: "openlookup.example.com" },
    });
    const body = await res.text();
    expect(body).toContain("http://openlookup.example.com/tools/validate-phone");
  });

  it("honors PUBLIC_HOST when set, overriding the Host header", async () => {
    process.env.PUBLIC_HOST = "https://prod.openlookup.io";
    const res = await app.request("/sitemap.xml", {
      headers: { Host: "openlookup.example.com" },
    });
    const body = await res.text();
    expect(body).toContain("https://prod.openlookup.io/tools/validate-phone");
    expect(body).not.toContain("openlookup.example.com");
  });

  it("does not require auth", async () => {
    const res = await app.request("/sitemap.xml");
    expect(res.status).toBe(200);
  });
});

describe("GET /robots.txt", () => {
  it("returns text 200 allowing everything by default", async () => {
    const res = await app.request("/robots.txt");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    const body = await res.text();
    expect(body).toContain("User-agent: *");
    expect(body).toContain("Allow: /");
  });

  it("disallows authenticated dashboard paths", async () => {
    const res = await app.request("/robots.txt");
    const body = await res.text();
    expect(body).toContain("Disallow: /dashboard");
    expect(body).toContain("Disallow: /api-keys");
    expect(body).toContain("Disallow: /lookups-history");
    expect(body).toContain("Disallow: /account");
  });

  it("emits a Sitemap line pointing at /sitemap.xml on the same host", async () => {
    process.env.PUBLIC_HOST = "https://prod.openlookup.io";
    const res = await app.request("/robots.txt");
    const body = await res.text();
    expect(body).toContain("Sitemap: https://prod.openlookup.io/sitemap.xml");
  });
});
