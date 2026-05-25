import { describe, it, expect, afterEach } from "bun:test";
import { vendorFetchJson } from "../../../src/wire-format/vendors/http";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("vendorFetchJson", () => {
  it("returns parsed JSON on a 2xx response", async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: 1 }), { status: 200 });
    expect(await vendorFetchJson("https://x.test")).toEqual({ ok: 1 });
  });

  it("returns null on a non-2xx response", async () => {
    globalThis.fetch = async () => new Response("nope", { status: 503 });
    expect(await vendorFetchJson("https://x.test")).toBeNull();
  });

  it("returns null when fetch throws", async () => {
    globalThis.fetch = async () => {
      throw new Error("network down");
    };
    expect(await vendorFetchJson("https://x.test")).toBeNull();
  });

  it("returns null on a 2xx response with malformed JSON", async () => {
    globalThis.fetch = async () => new Response("{not json", { status: 200 });
    expect(await vendorFetchJson("https://x.test")).toBeNull();
  });
});
