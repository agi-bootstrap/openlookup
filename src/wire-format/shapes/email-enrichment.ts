import type { ShapeBuilder } from "../types";

/**
 * email-enrichment envelope-compatibility shape builder.
 *
 * Computed — no vendor. OpenLookup's native emailEnrichment validator already
 * predicts the email; this builder restructures that native output into
 * the envelope's insights.email_enrichment block and classification keys. With an
 * empty native (the parity null case) every field degrades to null.
 */
export const emailEnrichmentShape: ShapeBuilder<{
  first_name: string;
  last_name: string;
  company_domain: string;
}> = ({ native }) => {
  const ins = (native.insights ?? {}) as Record<string, unknown>;
  const query = (ins.query ?? {}) as Record<string, unknown>;
  const match = (ins.match ?? {}) as Record<string, unknown>;

  const email = (match.email as string | null) ?? null;
  const domain = (query.domain as string | null) ?? null;
  const first_name = (query.first_name as string | null) ?? null;
  const last_name = (query.last_name as string | null) ?? null;
  const message = (match.note as string | null) ?? null;
  const matched = match.found === true;

  return {
    insights: {
      email_enrichment: { email, domain, message, first_name, last_name },
    },
    classification: {
      domain,
      email,
      first_name,
      last_name,
      matched,
      message,
    },
  };
};
