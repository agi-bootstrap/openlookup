process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { app } from "../../src/server";

const LABEL_PREFIX = "routetest-phone";
const TEST_KEY = `lk_${"2".repeat(48)}`;

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE label LIKE ?", [`${LABEL_PREFIX}-%`]);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    hashApiKey(TEST_KEY),
    `${LABEL_PREFIX}-active`,
    Date.now(),
  ]);
});

describe("POST /v1/validate/phone", () => {
  it("returns 401 without API key", async () => {
    const res = await app.request("/v1/validate/phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "+14155552671" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 200 with valid key and phone", async () => {
    const res = await app.request("/v1/validate/phone", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({ phone: "+14155552671" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { valid: boolean; country_code: string | null };
    expect(body.valid).toBe(true);
    expect(body.country_code).toBe("US");
  });

  it("returns 400 for missing phone field", async () => {
    const res = await app.request("/v1/validate/phone", {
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
