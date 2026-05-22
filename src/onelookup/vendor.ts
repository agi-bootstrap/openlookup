/**
 * VendorAdapter — the seam between OpenLookup's 1Lookup-compatibility layer and
 * real third-party data vendors. The only adapter shipped today is
 * NullVendorAdapter, which returns null for every method; shape builders then
 * emit 1Lookup's field keys with null values (honest — never fabricated).
 *
 * Wiring a real vendor later means implementing this interface and passing it
 * to setVendorAdapter() — no shape change anywhere else.
 *
 * The interface grows one method per vendor-backed endpoint as endpoints are
 * built. Foundation plan: hlrLookup only.
 */

/** Raw HLR-lookup vendor result (mirrors 1Lookup's insights.hlr_result). */
export interface HlrVendorResult {
  id: string | null;
  cost: string | null;
  imsi: string | null;
  msisdn: string | null;
  country: string | null;
  country_code: string | null;
  country_prefix: string | null;
  is_ported: boolean | null;
  is_roaming: boolean | null;
  timestamp: string | null;
  data_source: string | null;
  current_carrier: string | null;
  current_mccmnc: string | null;
  original_carrier: string | null;
  original_mccmnc: string | null;
  ported_carrier: string | null;
  ported_country: string | null;
  roaming_carrier: string | null;
  roaming_country: string | null;
  connectivity_status: string | null;
}

export interface VendorAdapter {
  /** Live HLR lookup. Returns null when no vendor is wired. */
  hlrLookup(phoneNumber: string): Promise<HlrVendorResult | null>;
}

/** The default adapter — no vendors wired; every method returns null. */
export class NullVendorAdapter implements VendorAdapter {
  async hlrLookup(_phoneNumber: string): Promise<HlrVendorResult | null> {
    return null;
  }
}

let activeAdapter: VendorAdapter = new NullVendorAdapter();

/** The currently configured vendor adapter. */
export function getVendorAdapter(): VendorAdapter {
  return activeAdapter;
}

/** Swap the active adapter (for future real adapters and for tests). */
export function setVendorAdapter(adapter: VendorAdapter): void {
  activeAdapter = adapter;
}
