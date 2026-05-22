process.env.DB_PATH = ":memory:";

import { describe, it, expect } from "bun:test";
import { Hono } from "hono";
import { z } from "zod";
import { runHandler } from "../../src/lib/handler";
import { clearResultCache } from "../../src/lib/result-cache";

const Req = z.object({ phone_number: z.string().min(1) }).strict();

function makeApp() {
  const app = new Hono();
  app.post("/probe", (c) =>
    runHandler(c, {
      endpoint: "phone",
      requestSchema: Req,
      cacheKey: (p) => p.phone_number.toLowerCase() as `${string}`,
      validate: () => ({
        insights: { native_block: { y: 2 } },
        classification: {},
        recommendations: {
          primary_action: "APPROVE",
          secondary_actions: [],
          user_message: "ok",
          business_rules: {},
        },
        risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 },
        data_sources: [],
      }),
      oneLookupShape: () => ({ insights: { onelookup_block: { z: 3 } } }),
    }),
  );
  return app;
}

describe("runHandler — oneLookupShape merge", () => {
  it("merges the shape builder's blocks into the response insights", async () => {
    clearResultCache();
    const res = await makeApp().request("/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone_number: "+14155552671" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { insights: { native_block: unknown; onelookup_block: unknown } };
    };
    expect(body.data.insights.native_block).toEqual({ y: 2 });
    expect(body.data.insights.onelookup_block).toEqual({ z: 3 });
  });

  it("a cache hit returns the merged shape (merge happens before caching)", async () => {
    clearResultCache();
    const app = makeApp();
    const body = JSON.stringify({ phone_number: "+14155559999" });
    const headers = { "Content-Type": "application/json" };

    // First request — cache miss; populates the cache with the merged result.
    const first = await app.request("/probe", { method: "POST", headers, body });
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as { data: { metadata: { cache_hit: boolean } } };
    expect(firstJson.data.metadata.cache_hit).toBe(false);

    // Second identical request — cache hit; the cached result must already be merged.
    const second = await app.request("/probe", { method: "POST", headers, body });
    expect(second.status).toBe(200);
    const secondJson = (await second.json()) as {
      data: { metadata: { cache_hit: boolean }; insights: { onelookup_block: unknown } };
    };
    expect(secondJson.data.metadata.cache_hit).toBe(true);
    expect(secondJson.data.insights.onelookup_block).toEqual({ z: 3 });
  });
});
