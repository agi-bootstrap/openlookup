// Canonical valid request body for every POST /api/v1 endpoint, keyed by the
// request path. Derived from tests/integration/endpoint-coverage.test.ts plus
// the two website endpoints. Use as the "happy path" input in integration and
// property tests.
export const FIXTURES: Record<string, Record<string, unknown>> = {
  "/api/v1/phone": { phone_number: "+14155552671" },
  "/api/v1/email": { email: "test@gmail.com" },
  "/api/v1/ip": { ip: "8.8.8.8" },
  "/api/v1/phone-spam": { phone_number: "+14155552671" },
  "/api/v1/phone-scrub": { phone_number: "+14155552671" },
  "/api/v1/hlr-lookup": { phone_number: "+14155552671" },
  "/api/v1/mnp-lookup": { phone_number: "+14155552671" },
  "/api/v1/nt-lookup": { phone_number: "+14155552671" },
  "/api/v1/reverse-ip-append": { ip: "8.8.8.8" },
  "/api/v1/reverse-phone-lookup": { phone_number: "+14155552671" },
  "/api/v1/reverse-email-append": { email: "john.doe@anthropic.com" },
  "/api/v1/phone-append": { input: { firstName: "Jane", lastName: "Smith", zip: "94102" } },
  "/api/v1/email-append": { input: { firstName: "Jane", lastName: "Smith", zip: "94102" } },
  "/api/v1/mobile-finder": { work_email: "jane@example.com" },
  "/api/v1/email-enrichment": {
    first_name: "Jane",
    last_name: "Smith",
    company_domain: "gmail.com",
  },
  "/api/v1/website-scraper": { url: "https://example.com" },
  "/api/v1/website-contacts-scraper": { domain: "example.com" },
  "/api/v1/domain-seo-intelligence": { domain: "example.com" },
  "/api/v1/search-intent-lookup": { query: "best phone validation API" },
};

/** Every POST /api/v1 endpoint path. */
export const ENDPOINT_PATHS = Object.keys(FIXTURES);
