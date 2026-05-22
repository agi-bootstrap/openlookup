import { validateIpRich } from "./ip-rich";
import type { ValidatorOutput } from "../lib/handler";

/**
 * Reverse-IP append.
 *
 * Wraps the IP intelligence response and adds an empty `contacts` block,
 * since identifying individual humans behind a public IP is (a) not
 * possible without a paid reverse-IP service and (b) legally fraught in
 * most jurisdictions. We return the geolocation truthfully and report
 * "no contacts available" for the contact append portion.
 */
export async function reverseIpAppend(ip: string): Promise<ValidatorOutput> {
  const base = await validateIpRich(ip);
  return {
    insights: {
      ip_intelligence: base.insights,
      contacts: {
        company: null,
        employee_count: null,
        industry: null,
        primary_contact: null,
        emails: [],
        phones: [],
        social_profiles: [],
        note: "No reverse-IP contact data source wired (paid feeds required)",
      },
    },
    classification: {
      ...(base.classification as Record<string, unknown>),
      append_status: "NO_CONTACTS_FOUND",
    },
    recommendations: base.recommendations,
    risk_assessment: base.risk_assessment,
    data_sources: base.data_sources,
    credits_cost: 0, // success-based: no contact found = no charge
  };
}
