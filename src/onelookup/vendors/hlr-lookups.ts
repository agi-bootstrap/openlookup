import type { HlrVendorResult, MnpVendorResult, NtVendorResult } from "../vendor";
import { vendorFetchJson } from "./http";

/**
 * hlr-lookups.com API v2 client — powers /api/v1/{hlr,mnp,nt}-lookup.
 *
 * Uses HTTP Basic auth (key:secret), which the API supports alongside its
 * digest scheme; Basic over HTTPS is sufficient for server-to-server calls and
 * avoids per-request HMAC signing. Every function returns null on any failure
 * (vendorFetchJson swallows non-2xx / timeout / network / parse errors), so a
 * vendor outage degrades the endpoint to honest nulls rather than a 500.
 */

const BASE_URL = "https://www.hlr-lookups.com/api/v2";

export interface HlrLookupsCreds {
  apiKey: string;
  apiSecret: string;
}

function basicAuth(cfg: HlrLookupsCreds): string {
  const token = Buffer.from(`${cfg.apiKey}:${cfg.apiSecret}`).toString("base64");
  return `Basic ${token}`;
}

/** POST a lookup; return the parsed result object, or null on any failure. */
async function postLookup(
  path: string,
  body: Record<string, unknown>,
  cfg: HlrLookupsCreds,
): Promise<Record<string, any> | null> {
  const raw = await vendorFetchJson(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: basicAuth(cfg),
    },
    body: JSON.stringify(body),
  });
  if (!raw || typeof raw !== "object") return null;
  return raw as Record<string, any>;
}

/** Live HLR lookup → HlrVendorResult. */
export async function fetchHlr(
  msisdn: string,
  cfg: HlrLookupsCreds,
): Promise<HlrVendorResult | null> {
  const r = await postLookup("/hlr-lookup", { msisdn }, cfg);
  if (!r) return null;
  return {
    id: r.id ?? null,
    cost: r.cost ?? null,
    imsi: r.imsi ?? null,
    msisdn: r.msisdn ?? null,
    country: r.original_country_name ?? null,
    country_code: r.original_country_code ?? null,
    country_prefix: r.original_country_prefix ?? null,
    is_ported: r.is_ported ?? null,
    is_roaming: r.is_roaming ?? null,
    timestamp: r.timestamp ?? null,
    data_source: r.data_source ?? null,
    // The response carries one current-network MCCMNC and one network name per
    // role; "current" = the ported network when ported, else the original.
    current_carrier: r.ported_network_name ?? r.original_network_name ?? null,
    current_mccmnc: r.mccmnc ?? null,
    original_carrier: r.original_network_name ?? null,
    original_mccmnc: null, // hlr-lookups returns only the current MCCMNC
    ported_carrier: r.ported_network_name ?? null,
    ported_country: r.ported_country_name ?? null,
    roaming_carrier: r.roaming_network_name ?? null,
    roaming_country: r.roaming_country_name ?? null,
    connectivity_status: r.connectivity_status ?? null,
  };
}

/** Live MNP (portability) lookup → MnpVendorResult. */
export async function fetchMnp(
  msisdn: string,
  cfg: HlrLookupsCreds,
): Promise<MnpVendorResult | null> {
  const r = await postLookup("/mnp-lookup", { msisdn }, cfg);
  if (!r) return null;
  return {
    id: r.id ?? null,
    cost: r.cost ?? null,
    msisdn: r.msisdn ?? null,
    country: r.original_country_name ?? null,
    country_code: r.original_country_code ?? null,
    country_prefix: r.original_country_prefix ?? null,
    is_ported: r.is_ported ?? null,
    number_type: null, // not part of the MNP response
    query_status: r.query_status ?? null,
    timestamp: r.timestamp ?? null,
    current_carrier: r.ported_network_name ?? r.original_network_name ?? null,
    current_mccmnc: r.mccmnc ?? null,
    original_carrier: r.original_network_name ?? null,
    original_mccmnc: null,
    ported_carrier: r.ported_network_name ?? null,
    ported_country: r.ported_country_name ?? null,
  };
}

/** Live NT (number-type) lookup → NtVendorResult. */
export async function fetchNt(
  numberInput: string,
  cfg: HlrLookupsCreds,
): Promise<NtVendorResult | null> {
  const r = await postLookup("/nt-lookup", { number: numberInput }, cfg);
  if (!r) return null;
  return {
    id: r.id ?? null,
    cost: r.cost ?? null,
    mccmnc: r.mccmnc ?? null,
    number: r.number ?? null,
    carrier: r.original_network_name ?? null,
    country: r.original_country_name ?? null,
    country_code: r.original_country_code ?? null,
    regions: r.regions ?? null,
    timezones: r.timezones ?? null,
    is_valid: r.is_valid ?? null,
    info_text: r.info_text ?? null,
    timestamp: r.timestamp ?? null,
    number_type: r.number_type ?? null,
    query_status: r.query_status ?? null,
    invalid_reason: r.invalid_reason ?? null,
    is_vanity_number: r.is_vanity_number ?? null,
    is_possibly_ported: r.is_possibly_ported ?? null,
    qualifies_for_hlr_lookup: r.qualifies_for_hlr_lookup ?? null,
  };
}
