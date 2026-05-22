/**
 * Vendor credentials, read from environment (see .env.example). A vendor with
 * no key configured is simply absent from the returned config — its
 * VendorAdapter method then returns null and the endpoint responds with that
 * vendor's fields null. loadVendorConfig takes an explicit env record so it is
 * trivially testable; production passes process.env.
 */
export interface VendorConfig {
  ipqs?: { apiKey: string };
  serper?: { apiKey: string };
  hlrLookups?: { apiKey: string; apiSecret: string };
  domDetailer?: { apiKey: string };
  realValidation?: { apiKey: string };
}

export function loadVendorConfig(
  env: Record<string, string | undefined> = process.env,
): VendorConfig {
  const cfg: VendorConfig = {};
  if (env.IPQS_API_KEY) cfg.ipqs = { apiKey: env.IPQS_API_KEY };
  if (env.SERPER_API_KEY) cfg.serper = { apiKey: env.SERPER_API_KEY };
  if (env.HLR_LOOKUPS_API_KEY && env.HLR_LOOKUPS_API_SECRET) {
    cfg.hlrLookups = {
      apiKey: env.HLR_LOOKUPS_API_KEY,
      apiSecret: env.HLR_LOOKUPS_API_SECRET,
    };
  }
  if (env.DOMDETAILER_API_KEY) {
    cfg.domDetailer = { apiKey: env.DOMDETAILER_API_KEY };
  }
  if (env.REALVALIDATION_API_KEY) {
    cfg.realValidation = { apiKey: env.REALVALIDATION_API_KEY };
  }
  return cfg;
}

/** True when at least one vendor is configured. */
export function hasAnyVendor(cfg: VendorConfig): boolean {
  return Object.keys(cfg).length > 0;
}
