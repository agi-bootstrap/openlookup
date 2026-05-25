process.env.DB_PATH = ":memory:";

import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { app } from "../../src/server";

const CANONICAL_PHRASE =
  "The open-source MCP for phone and telecom validation. HLR, MNP, carrier, line-type — plus email, IP, and 16 other validation endpoints";

const REPO_ROOT = path.resolve(import.meta.dir, "../..");

describe("cross-surface tagline consistency", () => {
  it("README.md contains the canonical phrase verbatim", () => {
    const body = readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");
    expect(body).toContain(CANONICAL_PHRASE);
  });

  it("llms.txt contains the canonical phrase verbatim", () => {
    const body = readFileSync(path.join(REPO_ROOT, "llms.txt"), "utf8");
    expect(body).toContain(CANONICAL_PHRASE);
  });

  it("llms-full.txt contains the canonical phrase verbatim", () => {
    const body = readFileSync(path.join(REPO_ROOT, "llms-full.txt"), "utf8");
    expect(body).toContain(CANONICAL_PHRASE);
  });

  it("openapi.json info.description contains the canonical phrase verbatim", () => {
    const raw = readFileSync(path.join(REPO_ROOT, "openapi.json"), "utf8");
    const spec = JSON.parse(raw) as { info: { description: string; summary: string } };
    // Either summary or description must contain it (different specs may
    // park it in either place — Spectral's info-description rule already
    // ensures description exists).
    const haystack = `${spec.info.summary ?? ""} ${spec.info.description ?? ""}`;
    expect(haystack).toContain(CANONICAL_PHRASE);
  });

  it("GET /api/v1 manifest description contains the canonical phrase", async () => {
    const res = await app.request("/api/v1");
    const body = (await res.json()) as { description: string };
    expect(body.description).toContain(CANONICAL_PHRASE);
  });

  it("GET /.well-known/mcp.json description includes the validation-API positioning", async () => {
    // The MCP descriptor is shorter; we don't require the full canonical
    // phrase verbatim but we do require it identifies as a phone/email/IP
    // validation server so agents can route to it.
    const res = await app.request("/.well-known/mcp.json");
    const body = (await res.json()) as { description: string };
    expect(body.description.toLowerCase()).toContain("phone");
    expect(body.description.toLowerCase()).toContain("email");
    expect(body.description.toLowerCase()).toContain("ip");
    expect(body.description.toLowerCase()).toContain("validation");
  });
});
