import type { EndpointType } from "../lib/envelope";
import type { ShapeBuilder } from "./types";
import { hlrLookupShape } from "./shapes/hlr-lookup";
import { mnpLookupShape } from "./shapes/mnp-lookup";
import { ntLookupShape } from "./shapes/nt-lookup";
import { phoneScrubShape } from "./shapes/phone-scrub";
import { phoneSpamShape } from "./shapes/phone-spam";
import { reverseIpAppendShape } from "./shapes/reverse-ip-append";
import { reversePhoneLookupShape } from "./shapes/reverse-phone-lookup";
import { reverseEmailAppendShape } from "./shapes/reverse-email-append";
import { phoneAppendShape } from "./shapes/phone-append";
import { emailAppendShape } from "./shapes/email-append";
import { emailEnrichmentShape } from "./shapes/email-enrichment";
import { websiteScraperShape } from "./shapes/website-scraper";
import { websiteContactsScraperShape } from "./shapes/website-contacts-scraper";
import { domainSeoIntelligenceShape } from "./shapes/domain-seo-intelligence";
import { searchIntentLookupShape } from "./shapes/search-intent-lookup";
import { mobileFinderShape } from "./shapes/mobile-finder";

/**
 * Registry of envelope shape builders, keyed by endpoint. Routes wire
 * `oneLookupShape: shapeBuilders[endpoint]`; the parity test iterates the keys.
 */
export const shapeBuilders: Partial<Record<EndpointType, ShapeBuilder<unknown>>> = {
  "hlr-lookup": hlrLookupShape as ShapeBuilder<unknown>,
  "mnp-lookup": mnpLookupShape as ShapeBuilder<unknown>,
  "nt-lookup": ntLookupShape as ShapeBuilder<unknown>,
  "phone-scrub": phoneScrubShape as ShapeBuilder<unknown>,
  "phone-spam": phoneSpamShape as ShapeBuilder<unknown>,
  "reverse-ip-append": reverseIpAppendShape as ShapeBuilder<unknown>,
  "reverse-phone-lookup": reversePhoneLookupShape as ShapeBuilder<unknown>,
  "reverse-email-append": reverseEmailAppendShape as ShapeBuilder<unknown>,
  "phone-append": phoneAppendShape as ShapeBuilder<unknown>,
  "email-append": emailAppendShape as ShapeBuilder<unknown>,
  "email-enrichment": emailEnrichmentShape as ShapeBuilder<unknown>,
  "website-scraper": websiteScraperShape as ShapeBuilder<unknown>,
  "website-contacts-scraper": websiteContactsScraperShape as ShapeBuilder<unknown>,
  "domain-seo-intelligence": domainSeoIntelligenceShape as ShapeBuilder<unknown>,
  "search-intent-lookup": searchIntentLookupShape as ShapeBuilder<unknown>,
  "mobile-finder": mobileFinderShape as ShapeBuilder<unknown>,
};
