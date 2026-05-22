process.env.DB_PATH = ":memory:";

import { describe, it, expect } from "bun:test";
import { app } from "../../src/server";

describe("GET /llms.txt", () => {
  it("returns 200 + markdown content type", async () => {
    const res = await app.request("/llms.txt");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/markdown");
    const body = await res.text();
    expect(body).toContain("# OpenLookup");
    expect(body).toContain("/api/v1");
    expect(body).toContain("Instructions for LLM agents");
  });

  it("does not require auth", async () => {
    const res = await app.request("/llms.txt"); // no Authorization header
    expect(res.status).toBe(200);
  });
});

describe("every URL referenced from llms.txt resolves", () => {
  it("every /docs/endpoints/*.md link in llms.txt returns 200", async () => {
    const res = await app.request("/llms.txt");
    const body = await res.text();
    // Find every URL matching http://localhost:3000/docs/endpoints/<name>.md.
    // [a-z0-9-]+ matches the current endpoint-naming convention (lowercase
    // + hyphens). A future endpoint with underscores, dots, or uppercase
    // would not match and would silently go untested — widen to [\w.-]+
    // if the naming convention ever changes.
    const re = /http:\/\/localhost:3000(\/docs\/endpoints\/[a-z0-9-]+\.md)/g;
    const paths = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) paths.add(m[1]!);
    expect(paths.size).toBeGreaterThanOrEqual(20);
    for (const p of paths) {
      const r = await app.request(p);
      expect(r.status).toBe(200);
      const ct = r.headers.get("content-type") ?? "";
      expect(ct).toContain("text/markdown");
    }
  });
});

describe("GET /docs/*.md (root docs)", () => {
  it("serves PRODUCTION.md as markdown", async () => {
    const res = await app.request("/docs/PRODUCTION.md");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/markdown");
    const body = await res.text();
    expect(body).toContain("Production Deployment Checklist");
  });

  it("returns 404 with envelope for unknown root doc", async () => {
    const res = await app.request("/docs/NONEXISTENT.md");
    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("path traversal on /docs/*.md is blocked by allowlist", async () => {
    const res = await app.request("/docs/..%2F..%2Fpackage.json.md");
    expect(res.status).toBe(404);
  });

  it("llms.txt no longer references the 4 deleted legacy doc links", async () => {
    const res = await app.request("/llms.txt");
    const body = await res.text();
    // These bullets pointed to .md files that did not exist on disk;
    // they were removed in favor of the per-endpoint docs + README.
    expect(body).not.toMatch(/\(docs\/QUICKSTART\.md\)/);
    expect(body).not.toMatch(/\(docs\/AUTH\.md\)/);
    expect(body).not.toMatch(/\(docs\/ENVELOPE\.md\)/);
    expect(body).not.toMatch(/\(docs\/MCP\.md\)/);
  });
});

describe("GET /llms-full.txt", () => {
  it("returns 200 + the full corpus", async () => {
    const res = await app.request("/llms-full.txt");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("# OpenLookup — Full Reference");
    expect(body.length).toBeGreaterThan(3000);
  });
});

describe("GET /api/v1 (manifest)", () => {
  it("returns the self-describing manifest", async () => {
    const res = await app.request("/api/v1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      name: string;
      version: string;
      base_url: string;
      endpoints: { method: string; path: string }[];
      related: { llms_txt: string; openapi: string; mcp_descriptor: string };
    };
    expect(body.name).toBe("OpenLookup API");
    expect(body.base_url).toBe("/api/v1");
    expect(body.endpoints.length).toBeGreaterThanOrEqual(20);
    expect(body.related.llms_txt).toBe("/llms.txt");
    expect(body.related.openapi).toBe("/api/v1/openapi.json");
    expect(body.related.mcp_descriptor).toBe("/.well-known/mcp.json");
  });

  it("does not require auth", async () => {
    const res = await app.request("/api/v1");
    expect(res.status).toBe(200);
  });
});

describe("GET /openapi.json", () => {
  it("returns a valid OpenAPI 3.1 spec", async () => {
    const res = await app.request("/openapi.json");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      openapi: string;
      info: { title: string };
      paths: Record<string, unknown>;
      tags: { name: string }[];
    };
    expect(body.openapi).toBe("3.1.0");
    expect(body.info.title).toBe("OpenLookup API");
    expect(Object.keys(body.paths).length).toBeGreaterThanOrEqual(20);
    expect(body.tags.length).toBeGreaterThanOrEqual(5);
  });

  it("is also served at /api/v1/openapi.json", async () => {
    const res = await app.request("/api/v1/openapi.json");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { openapi: string };
    expect(body.openapi).toBe("3.1.0");
  });
});

describe("GET /.well-known/mcp.json", () => {
  it("returns the MCP server descriptor", async () => {
    const res = await app.request("/.well-known/mcp.json");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      name: string;
      transports: string[];
      tools: { name: string; description: string }[];
    };
    expect(body.name).toBe("openlookup");
    expect(body.transports).toContain("stdio");
    expect(body.transports).toContain("streamable-http");
    expect(body.tools.length).toBeGreaterThanOrEqual(8);
    const names = body.tools.map((t) => t.name);
    expect(names).toContain("validate_phone");
    expect(names).toContain("validate_email");
    expect(names).toContain("lookup_account");
  });
});

describe("GET /.well-known/api-catalog", () => {
  it("returns the RFC 9727 catalog", async () => {
    const res = await app.request("/.well-known/api-catalog");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { apis: { openapi: string; mcp: string }[] };
    expect(body.apis[0]?.openapi).toBe("/api/v1/openapi.json");
    expect(body.apis[0]?.mcp).toBe("/.well-known/mcp.json");
  });
});

describe("Discovery doesn't leak through to authenticated routes", () => {
  it("POST /api/v1/phone still requires auth", async () => {
    const res = await app.request("/api/v1/phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone_number: "+14155552671" }),
    });
    expect(res.status).toBe(401);
  });
});
