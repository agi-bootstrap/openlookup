import { describe, it, expect, afterEach } from "bun:test";
import {
  fetchHlr,
  fetchMnp,
  fetchNt,
} from "../../../src/wire-format/vendors/hlr-lookups";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const cfg = { apiKey: "k", apiSecret: "s" };

function stub(status: number, body: unknown): void {
  globalThis.fetch = async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
    });
}

describe("hlr-lookups fetchHlr", () => {
  it("maps an HLR response into HlrVendorResult", async () => {
    stub(200, {
      id: "hlr-1",
      msisdn: "+14155552671",
      connectivity_status: "CONNECTED",
      mccmnc: "310410",
      imsi: "310410123456789",
      is_ported: true,
      is_roaming: false,
      original_network_name: "Verizon",
      original_country_name: "United States",
      original_country_code: "US",
      original_country_prefix: "1",
      ported_network_name: "AT&T",
      ported_country_name: "United States",
      roaming_network_name: null,
      roaming_country_name: null,
      cost: "0.0100",
      timestamp: "2026-05-22T00:00:00Z",
      data_source: "live",
    });
    const r = await fetchHlr("+14155552671", cfg);
    expect(r?.connectivity_status).toBe("CONNECTED");
    expect(r?.country).toBe("United States");
    expect(r?.country_code).toBe("US");
    expect(r?.country_prefix).toBe("1");
    expect(r?.is_ported).toBe(true);
    expect(r?.imsi).toBe("310410123456789");
    expect(r?.original_carrier).toBe("Verizon");
    expect(r?.ported_carrier).toBe("AT&T");
    expect(r?.current_carrier).toBe("AT&T"); // ported network wins
    expect(r?.current_mccmnc).toBe("310410");
  });

  it("uses the original network as current_carrier when not ported", async () => {
    stub(200, { msisdn: "+1", is_ported: false, original_network_name: "Verizon" });
    const r = await fetchHlr("+1", cfg);
    expect(r?.current_carrier).toBe("Verizon");
  });

  it("returns null on a non-2xx response", async () => {
    stub(401, "unauthorized");
    expect(await fetchHlr("+1", cfg)).toBeNull();
  });

  it("returns null when fetch throws", async () => {
    globalThis.fetch = async () => {
      throw new Error("network down");
    };
    expect(await fetchHlr("+1", cfg)).toBeNull();
  });
});

describe("hlr-lookups fetchMnp", () => {
  it("maps an MNP response into MnpVendorResult", async () => {
    stub(200, {
      id: "mnp-1",
      msisdn: "+14155552671",
      query_status: "OK",
      mccmnc: "310410",
      is_ported: true,
      original_network_name: "Verizon",
      original_country_name: "United States",
      original_country_code: "US",
      original_country_prefix: "1",
      ported_network_name: "AT&T",
      ported_country_name: "United States",
      cost: "0.0050",
      timestamp: "2026-05-22T00:00:00Z",
    });
    const r = await fetchMnp("+14155552671", cfg);
    expect(r?.query_status).toBe("OK");
    expect(r?.is_ported).toBe(true);
    expect(r?.current_carrier).toBe("AT&T");
    expect(r?.current_mccmnc).toBe("310410");
    expect(r?.country).toBe("United States");
  });

  it("returns null on a non-2xx response", async () => {
    stub(500, "err");
    expect(await fetchMnp("+1", cfg)).toBeNull();
  });
});

describe("hlr-lookups fetchNt", () => {
  it("maps an NT response into NtVendorResult", async () => {
    stub(200, {
      id: "nt-1",
      number: "+14155552671",
      number_type: "MOBILE",
      query_status: "OK",
      is_valid: true,
      invalid_reason: null,
      is_possibly_ported: false,
      is_vanity_number: false,
      qualifies_for_hlr_lookup: true,
      mccmnc: "310410",
      original_network_name: "Verizon",
      original_country_name: "United States",
      original_country_code: "US",
      regions: ["California"],
      timezones: ["America/Los_Angeles"],
      info_text: "valid mobile number",
      cost: "0.0020",
      timestamp: "2026-05-22T00:00:00Z",
    });
    const r = await fetchNt("+14155552671", cfg);
    expect(r?.number_type).toBe("MOBILE");
    expect(r?.is_valid).toBe(true);
    expect(r?.carrier).toBe("Verizon");
    expect(r?.country).toBe("United States");
    expect(r?.regions).toEqual(["California"]);
    expect(r?.timezones).toEqual(["America/Los_Angeles"]);
    expect(r?.qualifies_for_hlr_lookup).toBe(true);
  });

  it("returns null when fetch throws", async () => {
    globalThis.fetch = async () => {
      throw new Error("network down");
    };
    expect(await fetchNt("+1", cfg)).toBeNull();
  });
});
