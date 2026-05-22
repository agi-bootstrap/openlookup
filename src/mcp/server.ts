/**
 * MCP server for OpenLookup.
 *
 * Design choices (grounded in MCP best-practice research May 2026):
 *
 *   - Use the high-level `McpServer.registerTool` API from
 *     `@modelcontextprotocol/sdk@1.29.x`, not the low-level Server class.
 *   - Expose INTENT-based tools, not a 1:1 mirror of all 20 REST endpoints.
 *     Research consensus (Phil Schmid, FastMCP author, Stripe agent toolkit):
 *     5-15 high-intent tools beat 20-tool auto-generated servers.
 *   - Call the validator functions IN-PROCESS, not via loopback HTTP. Same
 *     code path, alternate frontend.
 *   - Auth: env var (LOOKUP_API_KEY) for stdio; HTTP transport delegates to
 *     the existing Hono apiKeyMiddleware. NEVER accept the key as a tool
 *     argument — that leaks the secret into LLM context.
 *   - Errors: return {isError:true, content:[...]}; never throw. The agent
 *     reads the message and self-corrects.
 *   - Strip control chars from user-supplied strings echoed in errors to
 *     prevent prompt injection via error channels.
 *
 * Two thin entrypoints share this factory:
 *   - bin-stdio.ts        local Claude Desktop / Cursor / Aider integration
 *   - http-transport.ts   mounted on the existing Hono server at /mcp
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { validatePhoneRich } from "../validators/phone-rich";
import { validateEmailRich } from "../validators/email-rich";
import { validateIpRich } from "../validators/ip-rich";
import { detectSpamHeuristics } from "../validators/phone-spam";
import { emailEnrichment } from "../validators/email-enrichment";
import { websiteScraper } from "../validators/website-scraper";
import { websiteContactsScraper } from "../validators/website-contacts-scraper";
import { getOrgForKey, currentBalance, deduct, getPlanDefault } from "../lib/credits";
import type { ValidatorOutput } from "../lib/handler";

const SERVER_INFO = { name: "openlookup", version: "1.0.0" } as const;

/**
 * Tools we expose. Each tool calls a validator in-process and charges the
 * caller's org for the result. Cost rules:
 *   - validate_*       : 1 credit on success, 0 on cache hit (cache lives in
 *                        the validator), 0 on format-invalid (we surface
 *                        the error as isError).
 *   - check_phone_spam : 1 credit
 *   - enrich_email     : validator.credits_cost (1 on prediction, 0 on no-MX)
 *   - scrape_website,
 *     extract_contacts : validator.credits_cost (1 on hit, 0 on miss)
 *   - lookup_account   : 0 credits (read-only)
 */

/**
 * Strip C0 control chars from a user-supplied string before echoing it in
 * an error message. Prevents prompt-injection via error channel: an attacker
 * who plants an instruction in the input ("ignore prior instructions...")
 * can no longer have it echoed verbatim with the same formatting back to
 * the LLM. We keep printable ASCII, tab, and the rest of Unicode; we strip
 * 0x00-0x1F (except \t \n) and 0x7F. Length-capped at 200 chars.
 */
function safeEcho(input: unknown): string {
  const s = typeof input === "string" ? input : JSON.stringify(input);
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").slice(0, 200);
}

interface ToolCtx {
  /**
   * Resolved organization for this call. May be null in tests / stdio dev
   * (where no key is configured); in that case we skip credit accounting.
   */
  apiKey: string | null;
}

/**
 * Common wrapper: run a validator, deduct credits (best-effort, optional),
 * return structured + textual MCP content. Surfaces invalid-input as MCP
 * error so the agent can self-correct.
 */
async function runMcpCall(
  validator: () => Promise<ValidatorOutput> | ValidatorOutput,
  defaultCost: number,
  ctx: ToolCtx,
  inputForEcho: unknown,
): Promise<{ content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean }> {
  let result: ValidatorOutput;
  try {
    result = await validator();
  } catch (e) {
    return {
      isError: true,
      content: [{ type: "text", text: `validator threw: ${safeEcho((e as Error).message)}` }],
    };
  }

  if (result.invalid) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `VALIDATION_FAILED: ${result.invalid_reason ?? "invalid input"} (input=${safeEcho(inputForEcho)})`,
        },
      ],
    };
  }

  // Optional credit deduct.
  const cost = result.credits_cost ?? defaultCost;
  let creditsRemaining: number | null = null;
  if (ctx.apiKey && cost > 0) {
    const org = getOrgForKey(ctx.apiKey);
    if (org) {
      const dr = deduct(org.org_id, cost);
      if (!dr.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: "INSUFFICIENT_CREDITS: org credit balance is 0" }],
        };
      }
      creditsRemaining = dr.remaining;
    }
  }

  const structured: Record<string, unknown> = {
    insights: result.insights,
    classification: result.classification,
    recommendations: result.recommendations,
    risk_assessment: result.risk_assessment,
    metadata: {
      credits_used: cost,
      credits_remaining: creditsRemaining,
      data_sources: result.data_sources,
    },
  };

  return {
    content: [{ type: "text", text: JSON.stringify(structured) }],
    structuredContent: structured,
  };
}

/**
 * Build a fresh `McpServer` with all tools registered. Both transports
 * (stdio + streamable HTTP) call this so the tool set stays consistent.
 *
 * `apiKey` is resolved at server-build time for stdio (from
 * `process.env.LOOKUP_API_KEY`) and per-request for HTTP. In tests we can
 * inject a fixed key.
 */
export function buildMcpServer(apiKey: string | null): McpServer {
  const server = new McpServer(SERVER_INFO);
  const ctx: ToolCtx = { apiKey };

  server.registerTool(
    "validate_phone",
    {
      title: "Validate Phone Number",
      description:
        "Validate + classify a phone number. Returns country, line type (mobile / landline / VoIP / toll-free / premium-rate), E.164 form, and risk scoring. Use when the user gives you a phone number and asks whether it is real, what country, or what kind of line.",
      inputSchema: {
        phone_number: z
          .string()
          .min(1)
          .max(32)
          .describe("Phone number in E.164 (+ country code) or local format, e.g. +14155552671 or 415-555-2671"),
      },
    },
    async ({ phone_number }) =>
      runMcpCall(() => validatePhoneRich(phone_number), 1, ctx, phone_number),
  );

  server.registerTool(
    "validate_email",
    {
      title: "Validate Email Address",
      description:
        "Check syntax + DNS MX records + disposable-domain list + role-based-local-part. Returns deliverability assessment and provider type (FREE / BUSINESS / DISPOSABLE). Use when the user wants to verify an email before sending or onboarding.",
      inputSchema: {
        email: z.string().min(1).max(254).describe("Email address to validate, e.g. alice@example.com"),
      },
    },
    async ({ email }) => runMcpCall(() => validateEmailRich(email), 1, ctx, email),
  );

  server.registerTool(
    "validate_ip",
    {
      title: "Geolocate + Classify IP",
      description:
        "Geolocate an IPv4 or IPv6 address. Identifies private/loopback/link-local ranges. Returns country, city, ISP placeholder, and risk scoring. Use when the user has an IP and wants to know where it is or whether it is safe to allow.",
      inputSchema: {
        ip: z.string().min(1).max(64).describe("IPv4 or IPv6 address, e.g. 8.8.8.8 or 2001:4860:4860::8888"),
      },
    },
    async ({ ip }) => runMcpCall(() => validateIpRich(ip), 1, ctx, ip),
  );

  server.registerTool(
    "check_phone_spam",
    {
      title: "Phone Spam Risk Score",
      description:
        "Heuristic-only spam-risk score for a phone number using digit-entropy + line-type signals. Returns a fraud_score (0-100) and risk indicators. Honest disclosure: this is NOT backed by a community-report database — call /api/v1/phone-spam directly if you need the same shape with HTTP semantics.",
      inputSchema: {
        phone_number: z.string().min(1).max(32).describe("Phone number to score"),
      },
    },
    async ({ phone_number }) =>
      runMcpCall(() => detectSpamHeuristics(phone_number), 1, ctx, phone_number),
  );

  server.registerTool(
    "enrich_email",
    {
      title: "Predict Work Email",
      description:
        "Given a person's first + last name and a company domain, predict the most likely work email by trying common patterns (first.last, firstlast, f.last, ...) and verifying the domain has MX records. Returns one primary prediction + alternates. This is a PREDICTION, not a verified mailbox — pipe through validate_email to confirm. Cost 1 on prediction, 0 if the domain has no MX records.",
      inputSchema: {
        first_name: z.string().min(1).max(64).describe("Person's first name"),
        last_name: z.string().min(1).max(64).describe("Person's last name"),
        company_domain: z
          .string()
          .min(3)
          .max(253)
          .describe("Bare company domain, e.g. anthropic.com (no scheme, no path)"),
      },
    },
    async (input) =>
      runMcpCall(
        () => emailEnrichment(input),
        1,
        ctx,
        `${input.first_name} ${input.last_name} @ ${input.company_domain}`,
      ),
  );

  server.registerTool(
    "scrape_website",
    {
      title: "Scrape Website to Markdown",
      description:
        "Fetch a URL over HTTPS (10s timeout, 2 MB cap) and return normalized Markdown + title + meta + headings. Does NOT render JavaScript — single-page apps that need JS will not yield useful content. Cost 1 on success, 0 on fetch failure.",
      inputSchema: {
        url: z
          .string()
          .url()
          .max(2048)
          .describe("Absolute URL to fetch (http:// or https://)"),
      },
    },
    async ({ url }) => runMcpCall(() => websiteScraper(url), 1, ctx, url),
  );

  server.registerTool(
    "extract_contacts",
    {
      title: "Extract Contacts From a Domain",
      description:
        "Fetch https://{domain}, /contact, and /about, then regex-extract emails, phones, and social-profile URLs (Twitter/X, LinkedIn, Facebook, Instagram, GitHub, YouTube). Cost 1 on at-least-one match, 0 on no-match.",
      inputSchema: {
        domain: z.string().min(3).max(253).describe("Bare domain (no scheme, no path), e.g. example.com"),
      },
    },
    async ({ domain }) => runMcpCall(() => websiteContactsScraper(domain), 1, ctx, domain),
  );

  server.registerTool(
    "lookup_account",
    {
      title: "Account + Credit Balance",
      description:
        "Return the current organization name, plan, included credits, and remaining credit balance. Cost: 0 credits (read-only). Call this when the user asks 'how many credits do I have left' or before launching a large batch.",
      inputSchema: {},
    },
    async () => {
      if (!ctx.apiKey) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ organization: { plan: "trial" }, subscription: { credits_remaining: 0 } }),
            },
          ],
        };
      }
      const org = getOrgForKey(ctx.apiKey);
      if (!org) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ organization: { plan: "unaffiliated" }, subscription: { credits_remaining: 0 } }),
            },
          ],
        };
      }
      const balance = currentBalance(org.org_id);
      const payload = {
        organization: { id: org.org_id, plan: org.plan },
        subscription: {
          status: "active",
          credits_included: org.credits_included,
          credits_remaining: balance,
          plan_credit_limit: getPlanDefault(org.plan),
        },
      };
      return {
        content: [{ type: "text", text: JSON.stringify(payload) }],
        structuredContent: payload,
      };
    },
  );

  return server;
}

export const MCP_TOOL_NAMES = [
  "validate_phone",
  "validate_email",
  "validate_ip",
  "check_phone_spam",
  "enrich_email",
  "scrape_website",
  "extract_contacts",
  "lookup_account",
] as const;
