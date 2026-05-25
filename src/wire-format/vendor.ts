/**
 * VendorAdapter — the seam between OpenLookup's envelope-compatibility layer and
 * real third-party data vendors. The only adapter shipped today is
 * NullVendorAdapter, which returns null for every method; shape builders then
 * emit the envelope's field keys with null values (honest — never fabricated).
 *
 * Wiring a real vendor later means implementing this interface and passing it
 * to setVendorAdapter() — no shape change anywhere else.
 *
 * Each result type mirrors the corresponding envelope insights.<name>_result
 * block; the field set is the parity contract (tests/fixtures/onelookup-
 * shapes.json, spec Appendix A). Every field is nullable — a vendor may omit
 * any of them.
 */

// --- Phone vendor results ----------------------------------------------------

/** Raw HLR-lookup vendor result (envelope insights.hlr_result). */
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

/** Raw MNP-lookup vendor result (envelope insights.mnp_result). */
export interface MnpVendorResult {
  id: string | null;
  cost: string | null;
  msisdn: string | null;
  country: string | null;
  country_code: string | null;
  country_prefix: string | null;
  is_ported: boolean | null;
  number_type: string | null;
  query_status: string | null;
  timestamp: string | null;
  current_carrier: string | null;
  current_mccmnc: string | null;
  original_carrier: string | null;
  original_mccmnc: string | null;
  ported_carrier: string | null;
  ported_country: string | null;
}

/** Raw NT-lookup (number-type) vendor result (envelope insights.nt_result). */
export interface NtVendorResult {
  id: string | null;
  cost: string | null;
  mccmnc: string | null;
  number: string | null;
  carrier: string | null;
  country: string | null;
  country_code: string | null;
  regions: string[] | null;
  timezones: string[] | null;
  is_valid: boolean | null;
  info_text: string | null;
  timestamp: string | null;
  number_type: string | null;
  query_status: string | null;
  invalid_reason: string | null;
  is_vanity_number: boolean | null;
  is_possibly_ported: boolean | null;
  qualifies_for_hlr_lookup: boolean | null;
}

/** Raw phone-scrub (DNC) vendor result (envelope insights.phone_scrub_result). */
export interface ScrubVendorResult {
  phone: string | null;
  matched: boolean | null;
  doNotCall: boolean | null;
  orderAmount: number | null;
  phoneTypeCode: string | null;
  processedTime: string | null;
  formattedPhone: string | null;
  phoneTypeLabel: string | null;
}

/** Raw spam-reputation vendor result (phone-spam envelope blocks). */
export interface SpamVendorResult {
  behavior: {
    call_duration_avg_seconds: number | null;
    call_frequency: string | null;
    callback_probability: number | null;
    voicemail_tendency: string | null;
  } | null;
  reputation: {
    geographic_spread: string | null;
    last_report_days_ago: number | null;
    report_count: number | null;
    report_velocity: string | null;
  } | null;
  network_analysis: {
    associated_numbers: string[] | null;
    campaign_id: string | null;
    origin_country: string | null;
  } | null;
  threat_intelligence: {
    data_theft_risk: string | null;
    financial_loss_risk: string | null;
    scam_types: string[] | null;
    target_demographics: string[] | null;
  } | null;
  classification: {
    caller_type: string | null;
    industry_category: string | null;
    persistence_level: string | null;
    sophistication_level: string | null;
    threat_category: string | null;
  } | null;
}

/** Raw reverse-phone vendor result (envelope insights.reverse_lookup_result). */
export interface ReversePhoneVendorResult {
  phone: string | null;
  email: string | null;
  matched: boolean | null;
  phone_type: string | null;
  do_not_call: boolean | null;
  company_name: string | null;
  order_amount: number | null;
  primary_name: string | null;
  secondary_name: string | null;
  processed_time: string | null;
  lookup_source: string | null;
  address: {
    line1: string | null;
    line2: string | null;
    city: string | null;
    state: string | null;
    zip: string | null;
    zip4: string | null;
  } | null;
}

// --- Email vendor results ----------------------------------------------------

/** Raw reverse-email vendor result (envelope insights.reverse_email_result). */
export interface ReverseEmailVendorResult {
  email: string | null;
  matched: boolean | null;
  meta: { orderAmount: number | null; processedTime: string | null } | null;
  address: {
    city: string | null;
    line1: string | null;
    state: string | null;
    country: string | null;
    zipCode: string | null;
  } | null;
  company: {
    name: string | null;
    country: string | null;
    website: string | null;
    industry: string | null;
    jobTitle: string | null;
    linkedInUrl: string | null;
  } | null;
  contact: {
    firstName: string | null;
    lastName: string | null;
    fullName: string | null;
  } | null;
  phones: {
    cellDnc: boolean | null;
    cellNumber: string | null;
    phoneDnc: boolean | null;
    phoneNumber: string | null;
  } | null;
}

// --- IP vendor results -------------------------------------------------------

/** Raw reverse-IP *contact* vendor result. The geo half of reverse-ip-append
 *  is computed from native IP intelligence; only the person/contact half needs
 *  a vendor (envelope insights.reverse_ip_result contact/address/meta fields). */
export interface ReverseIpContactVendorResult {
  matched: boolean | null;
  meta: {
    confidence: number | null;
    lastSeenDate: string | null;
    orderAmount: number | null;
    processedTime: string | null;
  } | null;
  address: {
    city: string | null;
    country: string | null;
    line1: string | null;
    line2: string | null;
    state: string | null;
    zipCode: string | null;
  } | null;
  contact: {
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    zip_code: string | null;
  } | null;
}

// --- Append (skip-trace) vendor results --------------------------------------

/** Name + address input for the append vendors (envelope request shape). */
export interface AppendInput {
  firstName: string;
  lastName: string;
  address?: string;
  city?: string;
  zip?: string;
}

/** Raw append vendor result (envelope insights.append_result, vendor half).
 *  phone_found is populated for phone-append; email_found for email-append. */
export interface AppendVendorResult {
  matched: boolean | null;
  phone_found: string | null;
  email_found: string | null;
  phone_type: string | null;
  phoneTypeLabel: string | null;
  do_not_call: boolean | null;
  order_amount: number | null;
  processed_time: string | null;
}

// --- Domain / SERP vendor results --------------------------------------------

/** Raw domain-SEO vendor result (envelope insights.domain_seo_intelligence_
 *  result — the full ~31-field raw vendor dump). */
export interface DomainSeoVendorResult {
  domain: string | null;
  domainAsEntered: string | null;
  mozDA: number | null;
  mozPA: number | null;
  mozRank: number | null;
  mozLinks: number | null;
  ahrefsDR: number | null;
  ahrefsRank: number | null;
  ahrefsBacklinks: number | null;
  ahrefsRefDomains: number | null;
  ahrefsOrganicKeywords: number | null;
  ahrefsTraffic: number | null;
  ahrefsTrafficValue: number | null;
  majesticCF: number | null;
  majesticTF: number | null;
  majesticLinks: number | null;
  majesticRefDomains: number | null;
  majesticRefEDU: number | null;
  majesticRefGov: number | null;
  majesticRefSubnets: number | null;
  majesticIPs: number | null;
  majesticTTF0Name: string | null;
  majesticTTF0Value: number | null;
  majesticTTF1Name: string | null;
  majesticTTF1Value: number | null;
  majesticTTF2Name: string | null;
  majesticTTF2Value: number | null;
  FB_comments: number | null;
  FB_shares: number | null;
  pinterest_pins: number | null;
  stumbles: number | null;
}

/** A single organic SERP result row. */
export interface SerpOrganicResult {
  title: string | null;
  link: string | null;
  snippet: string | null;
  position: number | null;
  date: string | null;
}

/** A single "people also ask" row. */
export interface SerpPeopleAlsoAsk {
  question: string | null;
  snippet: string | null;
  title: string | null;
  link: string | null;
}

/** Raw SERP vendor result (envelope insights.search_intent_result). */
export interface SerpVendorResult {
  answerBox: unknown;
  knowledgeGraph: unknown;
  searchParameters: {
    q: string | null;
    engine: string | null;
    num: number | null;
    type: string | null;
  } | null;
  organic: SerpOrganicResult[] | null;
  peopleAlsoAsk: SerpPeopleAlsoAsk[] | null;
  relatedSearches: { query: string | null }[] | null;
}

// --- The adapter -------------------------------------------------------------

/**
 * The vendor seam. The interface carries one method per vendor-backed endpoint.
 * `website-scraper` / `website-contacts-scraper` / `email-enrichment` are
 * computed in-house and have no vendor method; `mobile-finder` is best-effort
 * and uncaptured (spec §10), so it has no method either.
 */
export interface VendorAdapter {
  hlrLookup(phoneNumber: string): Promise<HlrVendorResult | null>;
  mnpLookup(phoneNumber: string): Promise<MnpVendorResult | null>;
  ntLookup(phoneNumber: string): Promise<NtVendorResult | null>;
  phoneScrub(phoneNumber: string): Promise<ScrubVendorResult | null>;
  spamReputation(phoneNumber: string): Promise<SpamVendorResult | null>;
  reversePhone(phoneNumber: string): Promise<ReversePhoneVendorResult | null>;
  reverseEmail(email: string): Promise<ReverseEmailVendorResult | null>;
  reverseIpContact(ip: string): Promise<ReverseIpContactVendorResult | null>;
  phoneAppend(input: AppendInput): Promise<AppendVendorResult | null>;
  emailAppend(input: AppendInput): Promise<AppendVendorResult | null>;
  domainSeo(domain: string): Promise<DomainSeoVendorResult | null>;
  serpSearch(query: string): Promise<SerpVendorResult | null>;
}

/** The default adapter — no vendors wired; every method returns null. */
export class NullVendorAdapter implements VendorAdapter {
  async hlrLookup(_phoneNumber: string): Promise<HlrVendorResult | null> {
    return null;
  }
  async mnpLookup(_phoneNumber: string): Promise<MnpVendorResult | null> {
    return null;
  }
  async ntLookup(_phoneNumber: string): Promise<NtVendorResult | null> {
    return null;
  }
  async phoneScrub(_phoneNumber: string): Promise<ScrubVendorResult | null> {
    return null;
  }
  async spamReputation(_phoneNumber: string): Promise<SpamVendorResult | null> {
    return null;
  }
  async reversePhone(
    _phoneNumber: string,
  ): Promise<ReversePhoneVendorResult | null> {
    return null;
  }
  async reverseEmail(_email: string): Promise<ReverseEmailVendorResult | null> {
    return null;
  }
  async reverseIpContact(
    _ip: string,
  ): Promise<ReverseIpContactVendorResult | null> {
    return null;
  }
  async phoneAppend(_input: AppendInput): Promise<AppendVendorResult | null> {
    return null;
  }
  async emailAppend(_input: AppendInput): Promise<AppendVendorResult | null> {
    return null;
  }
  async domainSeo(_domain: string): Promise<DomainSeoVendorResult | null> {
    return null;
  }
  async serpSearch(_query: string): Promise<SerpVendorResult | null> {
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
