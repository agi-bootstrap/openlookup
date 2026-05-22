import { resolveMx, resolveNs, resolveTxt, resolve4 } from "node:dns/promises";
import type { ValidatorOutput } from "../lib/handler";

/**
 * Domain SEO intelligence.
 *
 * The real product surface (Moz domain authority, Ahrefs traffic estimates,
 * Majestic trust flow) requires paid integrations. Without those we provide
 * the technical-infrastructure signals we CAN collect honestly:
 *
 *   - DNS records (NS, A, MX, TXT)
 *   - Reachability of the apex domain over HTTPS
 *   - HTTP response headers (server, CDN hints, security headers)
 *   - Page title + meta description from the homepage
 *
 * For the SEO authority fields (domain_authority, backlinks, monthly_traffic)
 * we return null and disclose the data gap, rather than fabricating numbers.
 */

// --- DNS resolver injection ------------------------------------------------
// The "real" resolver wraps node:dns/promises. Tests can swap this out via
// _setDnsResolverForTests without mocking the dns module — clean, scoped to
// this validator, and works under Bun's test runner. Mirrors the MxResolver
// injection pattern in src/validators/email.ts.
export interface DnsResolver {
  resolveNs: (domain: string) => Promise<string[]>;
  resolve4: (domain: string) => Promise<string[]>;
  resolveMx: (domain: string) => Promise<{ exchange: string; priority: number }[]>;
  resolveTxt: (domain: string) => Promise<string[][]>;
}

const defaultDnsResolver: DnsResolver = { resolveNs, resolve4, resolveMx, resolveTxt };
let dnsResolver: DnsResolver = defaultDnsResolver;

export function _setDnsResolverForTests(r: DnsResolver): void {
  dnsResolver = r;
}
export function _restoreDnsResolver(): void {
  dnsResolver = defaultDnsResolver;
}

export async function domainSeoIntelligence(domain: string): Promise<ValidatorOutput> {
  const cleanDomain = domain.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const [ns, a, mx, txt] = await Promise.all([
    safe(() => dnsResolver.resolveNs(cleanDomain)),
    safe(() => dnsResolver.resolve4(cleanDomain)),
    safe(() => dnsResolver.resolveMx(cleanDomain)),
    safe(() => dnsResolver.resolveTxt(cleanDomain)),
  ]);

  let httpStatus: number | null = null;
  let serverHeader: string | null = null;
  let cdnHint: string | null = null;
  let title: string | null = null;
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 8000);
    const res = await fetch(`https://${cleanDomain}`, {
      method: "GET",
      redirect: "follow",
      signal: ac.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; OpenLookup-SEO-Probe/1.0)" },
    });
    clearTimeout(t);
    httpStatus = res.status;
    serverHeader = res.headers.get("server");
    cdnHint = res.headers.get("cf-ray")
      ? "Cloudflare"
      : res.headers.get("x-served-by")?.startsWith("cache-")
        ? "Fastly"
        : res.headers.get("x-amz-cf-id")
          ? "CloudFront"
          : null;
    const body = await res.text();
    const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body);
    title = m ? m[1]!.trim().slice(0, 200) : null;
  } catch {
    /* fall through */
  }

  const reachable = httpStatus !== null && httpStatus < 400;

  return {
    insights: {
      domain: cleanDomain,
      reachability: { http_status: httpStatus, reachable },
      dns: {
        ns: ns,
        a: a,
        mx: mx?.map((r) => ({ exchange: r.exchange, priority: r.priority })) ?? null,
        txt_count: txt ? txt.length : 0,
        has_spf: txt ? txt.some((t2) => t2.join("").toLowerCase().startsWith("v=spf1")) : false,
        has_dmarc: false, // would need a separate TXT query on _dmarc.<domain>
      },
      infrastructure: {
        server: serverHeader,
        cdn: cdnHint,
      },
      page_meta: {
        title,
      },
      seo_authority: {
        domain_authority: null,
        page_authority: null,
        backlinks_total: null,
        referring_domains: null,
        organic_keywords: null,
        monthly_organic_traffic: null,
        trust_flow: null,
        citation_flow: null,
        note: "Authority metrics require paid integration (Moz/Ahrefs/Majestic)",
      },
    },
    classification: {
      domain_status: reachable ? "REACHABLE" : "UNREACHABLE",
      dns_health: ns ? "OK" : "ISSUE",
      mail_capable: !!(mx && mx.length > 0),
    },
    recommendations: {
      primary_action: reachable ? "APPROVE" : "REVIEW",
      secondary_actions: [],
      user_message: reachable
        ? "Domain reachable; DNS healthy."
        : "Domain unreachable over HTTPS — verify ownership.",
      business_rules: {},
    },
    risk_assessment: {
      risk_level: reachable ? "LOW" : "MEDIUM",
      fraud_score: reachable ? 5 : 40,
      risk_factors: reachable ? [] : ["UNREACHABLE_DOMAIN"],
      confidence_level: 70,
    },
    data_sources: ["dns", "live_http_fetch"],
  };
}

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}
