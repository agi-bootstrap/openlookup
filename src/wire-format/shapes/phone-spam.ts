import type { ShapeBuilder } from "../types";

/**
 * phone-spam envelope-compatibility shape builder.
 *
 * Backed by a spam-reputation vendor. The envelope splits the result across four
 * insight blocks (behavior / reputation / network_analysis / threat_
 * intelligence) plus classification. With NullVendorAdapter every field is null.
 * business_rules are conservative: with no spam signal, do not auto-block.
 *
 * The native phone-spam validator's own insights.spam_intelligence block is
 * left untouched — this only adds the envelope's blocks (D1 superset).
 */
export const phoneSpamShape: ShapeBuilder<{ phone_number: string }> = async ({
  parsed,
  vendor,
}) => {
  const v = await vendor.spamReputation(parsed.phone_number);

  return {
    insights: {
      behavior: {
        call_duration_avg_seconds: v?.behavior?.call_duration_avg_seconds ?? null,
        call_frequency: v?.behavior?.call_frequency ?? null,
        callback_probability: v?.behavior?.callback_probability ?? null,
        voicemail_tendency: v?.behavior?.voicemail_tendency ?? null,
      },
      reputation: {
        geographic_spread: v?.reputation?.geographic_spread ?? null,
        last_report_days_ago: v?.reputation?.last_report_days_ago ?? null,
        report_count: v?.reputation?.report_count ?? null,
        report_velocity: v?.reputation?.report_velocity ?? null,
      },
      network_analysis: {
        associated_numbers: v?.network_analysis?.associated_numbers ?? null,
        campaign_id: v?.network_analysis?.campaign_id ?? null,
        origin_country: v?.network_analysis?.origin_country ?? null,
      },
      threat_intelligence: {
        data_theft_risk: v?.threat_intelligence?.data_theft_risk ?? null,
        financial_loss_risk: v?.threat_intelligence?.financial_loss_risk ?? null,
        scam_types: v?.threat_intelligence?.scam_types ?? null,
        target_demographics: v?.threat_intelligence?.target_demographics ?? null,
      },
    },
    classification: {
      caller_type: v?.classification?.caller_type ?? null,
      industry_category: v?.classification?.industry_category ?? null,
      persistence_level: v?.classification?.persistence_level ?? null,
      sophistication_level: v?.classification?.sophistication_level ?? null,
      threat_category: v?.classification?.threat_category ?? null,
    },
    business_rules: {
      allow_callback: true,
      auto_block: false,
      risk_notification: false,
      show_warning: false,
    },
  };
};
