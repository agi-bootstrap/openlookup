import { websiteScraper } from "./website-scraper";
import type { ValidatorOutput } from "../lib/handler";

const EMAIL_RE = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g;
const SOCIAL_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: "twitter", re: /https?:\/\/(?:www\.)?(?:twitter|x)\.com\/[A-Za-z0-9_]+/g },
  { name: "linkedin", re: /https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|company|company-beta|school)\/[A-Za-z0-9-_%]+/g },
  { name: "facebook", re: /https?:\/\/(?:www\.)?facebook\.com\/[A-Za-z0-9.\-_]+/g },
  { name: "instagram", re: /https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]+/g },
  { name: "github", re: /https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9-]+/g },
  { name: "youtube", re: /https?:\/\/(?:www\.)?youtube\.com\/(?:c\/|user\/|channel\/|@)[A-Za-z0-9\-_]+/g },
];

/**
 * Website contacts scraper.
 *
 * Fetches the domain root + /contact + /about (best-effort) and extracts:
 *   - email addresses (regex)
 *   - phone numbers (regex)
 *   - social profile URLs
 * Filters obviously-non-contact emails (e.g., js@cdn) by domain heuristics.
 *
 * Honest limitations: no JS rendering, no crawling deep pages. We hit up
 * to 3 paths on the target domain.
 */
export async function websiteContactsScraper(domain: string): Promise<ValidatorOutput> {
  const cleanDomain = domain.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const candidates = [
    `https://${cleanDomain}`,
    `https://${cleanDomain}/contact`,
    `https://${cleanDomain}/about`,
  ];

  const emails = new Set<string>();
  const phones = new Set<string>();
  const socials = new Map<string, Set<string>>();
  let pagesFetched = 0;
  let pagesOk = 0;

  for (const url of candidates) {
    pagesFetched++;
    const out = await websiteScraper(url);
    const insights = out.insights as Record<string, unknown>;
    if (insights.scrape_status === "FAILED" || insights.error) continue;
    pagesOk++;
    const content = (insights.content as string) ?? "";
    for (const m of content.matchAll(EMAIL_RE)) {
      const e = m[0].toLowerCase();
      // Skip cdn / image-asset noise.
      if (!/\.(png|jpg|jpeg|gif|svg|webp|js|css)$/i.test(e)) emails.add(e);
    }
    for (const m of content.matchAll(PHONE_RE)) {
      const digits = m[0].replace(/\D/g, "");
      if (digits.length >= 7 && digits.length <= 15) phones.add(m[0].trim());
    }
    for (const { name, re } of SOCIAL_PATTERNS) {
      for (const m of content.matchAll(re)) {
        if (!socials.has(name)) socials.set(name, new Set());
        socials.get(name)!.add(m[0]);
      }
    }
  }

  const emailList = Array.from(emails).slice(0, 50);
  const phoneList = Array.from(phones).slice(0, 50);
  const socialList = Array.from(socials.entries()).flatMap(([name, urls]) =>
    Array.from(urls)
      .slice(0, 5)
      .map((u) => ({ platform: name, url: u })),
  );
  const matched = emailList.length + phoneList.length + socialList.length > 0;

  return {
    insights: {
      domain: cleanDomain,
      pages_fetched: pagesFetched,
      pages_successful: pagesOk,
      contacts: {
        emails: emailList,
        phones: phoneList,
        social_profiles: socialList,
      },
    },
    classification: {
      scrape_status: pagesOk > 0 ? "OK" : "FAILED",
      contact_density: matched ? (emailList.length + phoneList.length >= 5 ? "HIGH" : "LOW") : "NONE",
    },
    recommendations: {
      primary_action: matched ? "APPROVE" : "RETRY",
      secondary_actions: [],
      user_message: matched
        ? `Extracted ${emailList.length} emails, ${phoneList.length} phones, ${socialList.length} social profiles.`
        : "No contacts found on standard contact pages.",
      business_rules: {},
    },
    risk_assessment: {
      risk_level: pagesOk > 0 ? "LOW" : "MEDIUM",
      fraud_score: 0,
      risk_factors: pagesOk > 0 ? [] : ["NO_RESPONSE_FROM_DOMAIN"],
      confidence_level: 80,
    },
    data_sources: ["live_http_fetch", "regex_extraction"],
    credits_cost: matched ? 1 : 0,
  };
}
