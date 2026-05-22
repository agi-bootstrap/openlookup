import {
  NullVendorAdapter,
  type HlrVendorResult,
  type MnpVendorResult,
  type NtVendorResult,
} from "../vendor";
import type { VendorConfig } from "../vendor-config";
import { fetchHlr, fetchMnp, fetchNt } from "./hlr-lookups";

/**
 * The real VendorAdapter. Extends NullVendorAdapter, so any method not
 * overridden here — or whose vendor key is absent from `cfg` — returns null
 * automatically. Each vendor phase adds one method override as its client
 * lands.
 */
export class HttpVendorAdapter extends NullVendorAdapter {
  constructor(protected readonly cfg: VendorConfig) {
    super();
  }

  async hlrLookup(phoneNumber: string): Promise<HlrVendorResult | null> {
    return this.cfg.hlrLookups
      ? fetchHlr(phoneNumber, this.cfg.hlrLookups)
      : null;
  }

  async mnpLookup(phoneNumber: string): Promise<MnpVendorResult | null> {
    return this.cfg.hlrLookups
      ? fetchMnp(phoneNumber, this.cfg.hlrLookups)
      : null;
  }

  async ntLookup(phoneNumber: string): Promise<NtVendorResult | null> {
    return this.cfg.hlrLookups
      ? fetchNt(phoneNumber, this.cfg.hlrLookups)
      : null;
  }
}
