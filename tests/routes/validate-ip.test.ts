process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { app } from "../../src/server";

const LABEL_PREFIX = "routetest-ip";
const TEST_KEY = `lk_${"3".repeat(48)}`;

// Check if GeoLite2 is available; skip geo-dependent tests if not.
const GEOLITE2_PATH = process.env.GEOLITE2_PATH ?? resolve(import.meta.dir, "../../data/GeoLite2-City.mmdb");
const hasGeoLite2 = existsSync(GEOLITE2_PATH);

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE label LIKE ?", [`${LABEL_PREFIX}-%`]);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    hashApiKey(TEST_KEY),
    `${LABEL_PREFIX}-active`,
    Date.now(),
  ]);
});

describe("POST /v1/validate/ip", () => {
  it("returns 401 without API key", async () => {
    const res = await app.request("/v1/validate/ip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip: "8.8.8.8" }),
    });
    expect(res.status).toBe(401);
  });

  it.skipIf(!hasGeoLite2)("returns 200 with valid key and IP", async () => {
    const res = await app.request("/v1/validate/ip", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({ ip: "8.8.8.8" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { valid: boolean; is_private: boolean };
    expect(body.valid).toBe(true);
    expect(body.is_private).toBe(false);
  });

  it("returns 400 for missing ip field", async () => {
    const res = await app.request("/v1/validate/ip", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});
