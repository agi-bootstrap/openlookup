import type { ShapeBuilder } from "../types";

/**
 * website-scraper envelope-compatibility shape builder.
 *
 * Computed — no vendor. OpenLookup's native websiteScraper already fetches and
 * extracts the page; this builder restructures that output into the envelope's
 * content_analysis + website_scraper_result blocks. The native scraper does not
 * extract anchor links, so links/linkCount are honestly empty/zero. With an
 * empty native (the parity null case) every field degrades to null/0/"".
 */
export const websiteScraperShape: ShapeBuilder<{ url: string }> = ({
  native,
}) => {
  const ins = (native.insights ?? {}) as Record<string, unknown>;
  const meta = (ins.meta ?? {}) as Record<string, unknown>;
  const content = typeof ins.content === "string" ? ins.content : "";
  const url = (ins.url as string | null) ?? null;
  const name = (ins.title as string | null) ?? null;
  const description = (meta.description as string | null) ?? null;
  const wordCount = typeof ins.word_count === "number" ? ins.word_count : null;
  const characterCount = content.length;
  const paragraphCount = content
    ? content.split(/\n{2,}/).filter((p) => p.trim().length > 0).length
    : 0;
  const hasContent = content.length > 0;
  const hasMetadata = description != null;

  return {
    insights: {
      content_analysis: {
        hasStructuredData: null, // native scraper does not detect JSON-LD
        linkCount: 0, // native scraper does not extract anchor links
        paragraphCount,
        wordCount,
      },
      website_scraper_result: {
        url,
        name,
        links: [], // native scraper does not extract anchor links
        content,
        description,
        characterCount,
      },
    },
    classification: {
      characterCount,
      contentLength: characterCount,
      description,
      hasContent,
      hasMetadata,
      linksCount: 0,
      name,
      url,
    },
    business_rules: {
      can_use_content: hasContent,
      content_available: hasContent,
      links_available: false,
      metadata_available: hasMetadata,
    },
  };
};
