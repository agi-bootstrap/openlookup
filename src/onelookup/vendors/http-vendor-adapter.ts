import { NullVendorAdapter } from "../vendor";
import type { VendorConfig } from "../vendor-config";

/**
 * The real VendorAdapter. Extends NullVendorAdapter, so any method not
 * overridden here — or whose vendor key is absent from `cfg` — returns null
 * automatically. Each vendor phase adds one method override as its client
 * lands; until then this behaves exactly like NullVendorAdapter.
 */
export class HttpVendorAdapter extends NullVendorAdapter {
  constructor(protected readonly cfg: VendorConfig) {
    super();
  }
}
