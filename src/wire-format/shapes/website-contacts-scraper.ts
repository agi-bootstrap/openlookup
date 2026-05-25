import type { ShapeBuilder } from "../types";

interface SocialProfile {
  platform: string;
  url: string;
}

/**
 * website-contacts-scraper envelope-compatibility shape builder.
 *
 * Computed — no vendor. OpenLookup's native websiteContactsScraper already
 * extracts emails / phones / social profiles; this builder restructures that
 * output into the envelope's blocks. the envelope's socials block carries only tiktok +
 * twitter; the native scraper does not extract TikTok, so tiktok is honestly
 * null. With an empty native (the parity null case) lists degrade to [].
 */
export const websiteContactsScraperShape: ShapeBuilder<{ domain: string }> = ({
  native,
}) => {
  const ins = (native.insights ?? {}) as Record<string, unknown>;
  const contacts = (ins.contacts ?? {}) as Record<string, unknown>;

  const emails = Array.isArray(contacts.emails) ? contacts.emails : [];
  const phones = Array.isArray(contacts.phones) ? contacts.phones : [];
  const profiles: SocialProfile[] = Array.isArray(contacts.social_profiles)
    ? (contacts.social_profiles as SocialProfile[])
    : [];

  const findSocial = (platform: string): string | null =>
    profiles.find((p) => p.platform === platform)?.url ?? null;
  const socials = { tiktok: findSocial("tiktok"), twitter: findSocial("twitter") };
  const socialsCount = Object.values(socials).filter((u) => u != null).length;
  const domain = (ins.domain as string | null) ?? null;

  return {
    insights: {
      emails,
      phones,
      socials,
      top_contacts_summary: null,
      website_contacts_scraper_result: { emails, phones, socials },
    },
    classification: {
      domain,
      emailsCount: emails.length,
      hasEmails: emails.length > 0,
      hasPhones: phones.length > 0,
      hasSocials: socialsCount > 0,
      phonesCount: phones.length,
      socialsCount,
    },
    business_rules: {
      allow_processing: emails.length + phones.length + socialsCount > 0,
    },
  };
};
