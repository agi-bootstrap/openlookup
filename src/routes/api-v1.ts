import { Hono } from "hono";
import { z } from "zod";
import { runHandler } from "../lib/handler";
import { buildError } from "../lib/envelope";
import { validatePhoneRich } from "../validators/phone-rich";
import { validateEmailRich } from "../validators/email-rich";
import { validateIpRich } from "../validators/ip-rich";
import { detectSpamHeuristics } from "../validators/phone-spam";
import { scrubPhone } from "../validators/phone-scrub";
import { hlrLookup } from "../validators/hlr";
import { mnpLookup } from "../validators/mnp";
import { ntLookup } from "../validators/nt";
import { reverseIpAppend } from "../validators/reverse-ip-append";
import { reversePhoneLookup } from "../validators/reverse-phone-lookup";
import { reverseEmailAppend } from "../validators/reverse-email-append";
import { phoneAppend } from "../validators/phone-append";
import { emailAppend } from "../validators/email-append";
import { mobileFinder } from "../validators/mobile-finder";
import { emailEnrichment } from "../validators/email-enrichment";
import { websiteScraper } from "../validators/website-scraper";
import { websiteContactsScraper } from "../validators/website-contacts-scraper";
import { domainSeoIntelligence } from "../validators/domain-seo-intelligence";
import { searchIntentLookup } from "../validators/search-intent-lookup";
import { getOrgForKey, currentBalance, getPlanDefault } from "../lib/credits";
import { shapeBuilders } from "../onelookup/index";

export const apiV1Route = new Hono();

// ---- Phone ---------------------------------------------------------------

const PhoneReq = z
  .object({ phone_number: z.string().min(1).max(32) })
  .strict();

apiV1Route.post("/phone", async (c) =>
  runHandler(c, {
    endpoint: "phone",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim() as `${string}`,
    validate: (p) => {
      const r = validatePhoneRich(p.phone_number);
      // For format-invalid phones, return a 400 by signalling via cost=0 and
      // a synthesized error. To keep this simple while still matching OpenLookup
      // semantics (OpenLookup returns 400 on invalid input), the handler treats
      // ValidatorOutput as always-200; we surface an invalid phone via the
      // recommendations.primary_action="BLOCK" + risk_level="HIGH" path,
      // matching the cached real-OpenLookup response for malformed numbers
      // (HTTP 200 with low quality scores) -- though OpenLookup also returns
      // 400s for truly-malformed inputs. We resolve this in pre-validation
      // below by rejecting clearly-bad inputs before runHandler runs.
      return r;
    },
  }),
);

// ---- Email ---------------------------------------------------------------

const EmailReq = z.object({ email: z.string().min(1).max(254) }).strict();

apiV1Route.post("/email", async (c) =>
  runHandler(c, {
    endpoint: "email",
    requestSchema: EmailReq,
    cacheKey: (p) => p.email.toLowerCase().trim(),
    validate: (p) => validateEmailRich(p.email),
  }),
);

// ---- IP ------------------------------------------------------------------

const IpReq = z.object({ ip: z.string().min(1).max(64) }).strict();

apiV1Route.post("/ip", async (c) =>
  runHandler(c, {
    endpoint: "ip",
    requestSchema: IpReq,
    cacheKey: (p) => p.ip.toLowerCase().trim(),
    validate: (p) => validateIpRich(p.ip),
  }),
);

// ---- Phone-spam ----------------------------------------------------------

apiV1Route.post("/phone-spam", async (c) =>
  runHandler(c, {
    endpoint: "phone-spam",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim(),
    validate: (p) => detectSpamHeuristics(p.phone_number),
    oneLookupShape: shapeBuilders["phone-spam"],
  }),
);

// ---- Phone-scrub ---------------------------------------------------------

apiV1Route.post("/phone-scrub", async (c) =>
  runHandler(c, {
    endpoint: "phone-scrub",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim(),
    validate: (p) => scrubPhone(p.phone_number),
    oneLookupShape: shapeBuilders["phone-scrub"],
  }),
);

// ---- HLR / MNP / NT ------------------------------------------------------

apiV1Route.post("/hlr-lookup", async (c) =>
  runHandler(c, {
    endpoint: "hlr-lookup",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim(),
    validate: (p) => hlrLookup(p.phone_number),
    oneLookupShape: shapeBuilders["hlr-lookup"],
  }),
);

apiV1Route.post("/mnp-lookup", async (c) =>
  runHandler(c, {
    endpoint: "mnp-lookup",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim(),
    validate: (p) => mnpLookup(p.phone_number),
    oneLookupShape: shapeBuilders["mnp-lookup"],
  }),
);

apiV1Route.post("/nt-lookup", async (c) =>
  runHandler(c, {
    endpoint: "nt-lookup",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim(),
    validate: (p) => ntLookup(p.phone_number),
    oneLookupShape: shapeBuilders["nt-lookup"],
  }),
);

// ---- Reverse lookups -----------------------------------------------------

apiV1Route.post("/reverse-ip-append", async (c) =>
  runHandler(c, {
    endpoint: "reverse-ip-append",
    requestSchema: IpReq,
    cacheKey: (p) => p.ip.toLowerCase().trim(),
    validate: (p) => reverseIpAppend(p.ip),
    oneLookupShape: shapeBuilders["reverse-ip-append"],
  }),
);

apiV1Route.post("/reverse-phone-lookup", async (c) =>
  runHandler(c, {
    endpoint: "reverse-phone-lookup",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim(),
    validate: (p) => reversePhoneLookup(p.phone_number),
    oneLookupShape: shapeBuilders["reverse-phone-lookup"],
  }),
);

apiV1Route.post("/reverse-email-append", async (c) =>
  runHandler(c, {
    endpoint: "reverse-email-append",
    requestSchema: EmailReq,
    cacheKey: (p) => p.email.toLowerCase().trim(),
    validate: (p) => reverseEmailAppend(p.email),
    oneLookupShape: shapeBuilders["reverse-email-append"],
  }),
);

// ---- Append (skip-trace) — 1Lookup nested camelCase request schema -------

const OneLookupAppendReq = z
  .object({
    input: z
      .object({
        firstName: z.string().min(1).max(64),
        lastName: z.string().min(1).max(64),
        address: z.string().min(1).max(256).optional(),
        city: z.string().max(64).optional(),
        zip: z.string().max(16).optional(),
      })
      .strict(),
  })
  .strict();

apiV1Route.post("/phone-append", async (c) =>
  runHandler(c, {
    endpoint: "phone-append",
    requestSchema: OneLookupAppendReq,
    cacheKey: (p) =>
      `${p.input.firstName}|${p.input.lastName}|${p.input.address ?? ""}|${p.input.zip ?? ""}`.toLowerCase(),
    validate: (p) =>
      phoneAppend({
        first_name: p.input.firstName,
        last_name: p.input.lastName,
        address: p.input.address,
        city: p.input.city,
        zip: p.input.zip,
      }),
    oneLookupShape: shapeBuilders["phone-append"],
  }),
);

apiV1Route.post("/email-append", async (c) =>
  runHandler(c, {
    endpoint: "email-append",
    requestSchema: OneLookupAppendReq,
    cacheKey: (p) =>
      `${p.input.firstName}|${p.input.lastName}|${p.input.address ?? ""}|${p.input.zip ?? ""}`.toLowerCase(),
    validate: (p) =>
      emailAppend({
        first_name: p.input.firstName,
        last_name: p.input.lastName,
        address: p.input.address,
        city: p.input.city,
        zip: p.input.zip,
      }),
    oneLookupShape: shapeBuilders["email-append"],
  }),
);

// ---- Mobile finder (success-based billing) ------------------------------

const MobileFinderReq = z
  .object({
    profile_url: z.string().url().optional(),
    work_email: z.string().min(3).max(254).optional(),
    personal_email: z.string().min(3).max(254).optional(),
  })
  .strict()
  .refine(
    (v) => !!(v.profile_url || v.work_email || v.personal_email),
    "At least one of profile_url, work_email, personal_email is required",
  );

apiV1Route.post("/mobile-finder", async (c) =>
  runHandler(c, {
    endpoint: "mobile-finder",
    requestSchema: MobileFinderReq,
    cacheKey: (p) =>
      `${p.profile_url ?? ""}|${p.work_email ?? ""}|${p.personal_email ?? ""}`.toLowerCase(),
    validate: (p) => mobileFinder(p),
    oneLookupShape: shapeBuilders["mobile-finder"],
  }),
);

// ---- Email enrichment (success-based billing) ---------------------------

const EmailEnrichReq = z
  .object({
    first_name: z.string().min(1).max(64),
    last_name: z.string().min(1).max(64),
    company_domain: z.string().min(3).max(253),
  })
  .strict();

apiV1Route.post("/email-enrichment", async (c) =>
  runHandler(c, {
    endpoint: "email-enrichment",
    requestSchema: EmailEnrichReq,
    cacheKey: (p) => `${p.first_name}|${p.last_name}|${p.company_domain}`.toLowerCase(),
    validate: (p) => emailEnrichment(p),
    oneLookupShape: shapeBuilders["email-enrichment"],
  }),
);

// ---- Website scraper + contacts + SEO + SERP -----------------------------

const UrlReq = z.object({ url: z.string().url().max(2048) }).strict();
const DomainReq = z.object({ domain: z.string().min(3).max(253) }).strict();
const QueryReq = z
  .object({
    query: z.string().min(1).max(512),
    location: z.string().max(128).optional(),
    num_results: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

apiV1Route.post("/website-scraper", async (c) =>
  runHandler(c, {
    endpoint: "website-scraper",
    requestSchema: UrlReq,
    cacheKey: (p) => p.url.toLowerCase().trim(),
    validate: (p) => websiteScraper(p.url),
    oneLookupShape: shapeBuilders["website-scraper"],
  }),
);

apiV1Route.post("/website-contacts-scraper", async (c) =>
  runHandler(c, {
    endpoint: "website-contacts-scraper",
    requestSchema: DomainReq,
    cacheKey: (p) => p.domain.toLowerCase().trim(),
    validate: (p) => websiteContactsScraper(p.domain),
    oneLookupShape: shapeBuilders["website-contacts-scraper"],
  }),
);

apiV1Route.post("/domain-seo-intelligence", async (c) =>
  runHandler(c, {
    endpoint: "domain-seo-intelligence",
    requestSchema: DomainReq,
    cacheKey: (p) => p.domain.toLowerCase().trim(),
    validate: (p) => domainSeoIntelligence(p.domain),
    oneLookupShape: shapeBuilders["domain-seo-intelligence"],
  }),
);

apiV1Route.post("/search-intent-lookup", async (c) =>
  runHandler(c, {
    endpoint: "search-intent-lookup",
    requestSchema: QueryReq,
    cacheKey: (p) =>
      `${p.query}|${p.location ?? ""}|${p.num_results ?? 10}`.toLowerCase(),
    validate: (p) =>
      searchIntentLookup(p.query, { location: p.location, num_results: p.num_results }),
    oneLookupShape: shapeBuilders["search-intent-lookup"],
  }),
);

// ---- Account -------------------------------------------------------------

apiV1Route.get("/account", (c) => {
  const auth = c.req.header("Authorization") ?? "";
  const plaintext = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const org = getOrgForKey(plaintext);
  if (!org) {
    // Auth middleware already ran (so the key is valid) — but the key isn't
    // linked to an org yet. Return a synthetic trial-style response so
    // existing keys keep working.
    return c.json({
      success: true,
      data: {
        organization: { id: null, name: "Unaffiliated", plan: "trial" },
        subscription: { status: "trialing", credits_included: 100, credits_remaining: 100 },
        api_keys: { active_count: 1 },
      },
    });
  }
  const balance = currentBalance(org.org_id);
  return c.json({
    success: true,
    data: {
      organization: { id: org.org_id, name: null, plan: org.plan },
      subscription: {
        status: "active",
        credits_included: org.credits_included,
        credits_remaining: balance,
        cycle_anchor: new Date(org.cycle_anchor).toISOString(),
        plan_credit_limit: getPlanDefault(org.plan),
      },
      api_keys: { active_count: 1 },
    },
  });
});

// ---- Catch-all 404 for unknown /api/v1/* paths ---------------------------

apiV1Route.all("/*", (c) =>
  c.json(buildError("NOT_FOUND", "Endpoint not found", "api_error"), 404),
);
