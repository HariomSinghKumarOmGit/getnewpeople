import type {
  BusinessResearchReport,
  ConsentStatus,
  PriorityTier,
  ScoringWeights,
} from "@/types/agencyos";

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  industry_relevance: 15,
  service_compatibility: 15,
  website_opportunity: 20,
  marketing_opportunity: 15,
  automation_opportunity: 10,
  business_activity: 10,
  verified_contact: 10,
  engagement: 5,
  buying_intent: 10,
};

const PRIORITY_INDUSTRIES = new Set([
  "Real Estate Agencies",
  "Dental Clinics",
  "Hospitals & Clinics",
  "Interior Designers",
  "Hotels & Resorts",
  "E-commerce Brands",
  "Construction Companies",
]);

export interface LeadScoreInput {
  industry: string;
  websiteUrl: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  linkedinUrl: string | null;
  rating: number | null;
  reviewCount: number;
  hasVerifiedEmail: boolean;
  hasPhone: boolean;
  consentStatus: ConsentStatus;
  hasResponded: boolean;
  requestedCallback: boolean;
  research: Pick<
    BusinessResearchReport,
    | "websiteReachable"
    | "httpsEnabled"
    | "mobileViewport"
    | "loadTimeMs"
    | "marketingOpportunities"
    | "automationOpportunities"
    | "recommendedServices"
  > | null;
}

export interface ComputedLeadScore {
  totalScore: number;
  businessFitScore: number;
  buyingIntentScore: number;
  priorityTier: PriorityTier;
  factorBreakdown: Record<string, { points: number; max: number; reason: string }>;
  explanation: string;
}

export function classifyPriorityTier(score: number): PriorityTier {
  if (score >= 80) return "High priority";
  if (score >= 60) return "Potential opportunity";
  if (score >= 40) return "Needs further research";
  return "Low priority";
}

export function computeLeadScore(
  lead: LeadScoreInput,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): ComputedLeadScore {
  if (lead.consentStatus === "opted_out" || lead.consentStatus === "dnd_blocked") {
    return {
      totalScore: 15,
      businessFitScore: 45,
      buyingIntentScore: 0,
      priorityTier: "Low priority",
      factorBreakdown: {
        compliance_gate: {
          points: 0,
          max: 100,
          reason: `Suppressed (${lead.consentStatus}): outreach blocked until explicit opt-in.`,
        },
      },
      explanation: `Lead is marked ${lead.consentStatus}. Business fit is separated from buying intent (0/100) and prioritized low for compliance.`,
    };
  }

  const breakdown: Record<string, { points: number; max: number; reason: string }> = {};

  // 1. Industry relevance
  const indMax = weights.industry_relevance;
  const indPts = PRIORITY_INDUSTRIES.has(lead.industry)
    ? indMax
    : Math.round(indMax * 0.72);
  breakdown.industry_relevance = {
    points: indPts,
    max: indMax,
    reason: PRIORITY_INDUSTRIES.has(lead.industry)
      ? `${lead.industry} has high LTV for agency retainers.`
      : `${lead.industry} is a supported SMB growth vertical.`,
  };

  // 2. Service compatibility
  const svcMax = weights.service_compatibility;
  const recCount = lead.research?.recommendedServices.length ?? (lead.websiteUrl ? 2 : 3);
  const svcPts = Math.min(svcMax, Math.round((Math.min(recCount, 3) / 3) * svcMax));
  breakdown.service_compatibility = {
    points: svcPts,
    max: svcMax,
    reason: `${recCount} high-fit agency services matched (Web Dev/Redesign, Social, Automation).`,
  };

  // 3. Website opportunity
  const webMax = weights.website_opportunity;
  let webPts = Math.round(webMax * 0.5);
  let webReason = "Website present; needs deeper inspection.";
  if (!lead.websiteUrl) {
    webPts = webMax;
    webReason = "No official website listed — strong Website Development opportunity.";
  } else if (lead.research) {
    let issues = 0;
    const notes: string[] = [];
    if (!lead.research.websiteReachable) {
      issues += 2;
      notes.push("website unreachable");
    }
    if (!lead.research.httpsEnabled) {
      issues += 1;
      notes.push("no HTTPS");
    }
    if (!lead.research.mobileViewport) {
      issues += 1;
      notes.push("missing mobile viewport tag");
    }
    if (lead.research.loadTimeMs && lead.research.loadTimeMs > 1800) {
      issues += 1;
      notes.push(`slow response (${lead.research.loadTimeMs}ms)`);
    }
    webPts = Math.min(webMax, Math.round(((Math.max(1, issues + 1)) / 4) * webMax));
    webReason =
      notes.length > 0
        ? `Observed gaps: ${notes.join(", ")}.`
        : "Website is live and functional; optimization & conversion funnel refresh opportunity.";
  }
  breakdown.website_opportunity = { points: webPts, max: webMax, reason: webReason };

  // 4. Marketing opportunity
  const mktMax = weights.marketing_opportunity;
  const hasSocial = Boolean(lead.instagramUrl || lead.facebookUrl || lead.linkedinUrl);
  const mktOppsCount = lead.research?.marketingOpportunities.length ?? (hasSocial ? 1 : 2);
  const mktPts = Math.min(
    mktMax,
    hasSocial
      ? Math.round(mktMax * (mktOppsCount >= 2 ? 0.9 : 0.7))
      : Math.round(mktMax * 0.85)
  );
  breakdown.marketing_opportunity = {
    points: mktPts,
    max: mktMax,
    reason: hasSocial
      ? "Social profile detected with room for conversion funnels and consistent content."
      : "No verified social links discovered — social media launch opportunity.",
  };

  // 5. Automation opportunity
  const autoMax = weights.automation_opportunity;
  const autoCount = lead.research?.automationOpportunities.length ?? 1;
  const autoPts = Math.min(autoMax, Math.round((Math.min(autoCount + 1, 3) / 3) * autoMax));
  breakdown.automation_opportunity = {
    points: autoPts,
    max: autoMax,
    reason:
      autoCount > 0
        ? "Clear inquiry capture, CRM routing, and booking automation upside."
        : "Standard appointment and follow-up automation potential.",
  };

  // 6. Business activity
  const actMax = weights.business_activity;
  const reviews = lead.reviewCount || 0;
  const rating = lead.rating || 0;
  let actPts = Math.round(actMax * 0.4);
  if (reviews >= 100 && rating >= 4.2) actPts = actMax;
  else if (reviews >= 25) actPts = Math.round(actMax * 0.75);
  breakdown.business_activity = {
    points: actPts,
    max: actMax,
    reason:
      reviews > 0
        ? `${rating.toFixed(1)}★ rating across ${reviews} reviews indicates active customer demand.`
        : "Limited public review metadata available.",
  };

  // 7. Verified contact availability
  const conMax = weights.verified_contact;
  const conPts =
    lead.hasVerifiedEmail && lead.hasPhone
      ? conMax
      : lead.hasVerifiedEmail || lead.hasPhone
      ? Math.round(conMax * 0.65)
      : 0;
  breakdown.verified_contact = {
    points: conPts,
    max: conMax,
    reason:
      conPts === conMax
        ? "Both verified email and phone channels available."
        : conPts > 0
        ? "Single verified contact channel available."
        : "No direct email or phone extracted yet.",
  };

  // 8. Previous engagement
  const engMax = weights.engagement;
  const engPts = lead.hasResponded ? engMax : 0;
  breakdown.engagement = {
    points: engPts,
    max: engMax,
    reason: lead.hasResponded
      ? "Prospect has replied or interacted with outreach."
      : "No two-way engagement recorded yet.",
  };

  // 9. Explicit buying intent
  const intMax = weights.buying_intent;
  let intPts = 0;
  if (lead.requestedCallback || lead.consentStatus === "callback_requested") intPts = intMax;
  else if (lead.consentStatus === "opted_in") intPts = Math.round(intMax * 0.85);
  else if (lead.hasResponded) intPts = Math.round(intMax * 0.6);
  breakdown.buying_intent = {
    points: intPts,
    max: intMax,
    reason:
      intPts >= Math.round(intMax * 0.8)
        ? "Explicit callback request or opt-in recorded."
        : "Cold/researched prospect — fit is distinct from verified buying intent.",
  };

  const fitMax =
    weights.industry_relevance +
    weights.service_compatibility +
    weights.website_opportunity +
    weights.marketing_opportunity +
    weights.automation_opportunity +
    weights.business_activity +
    weights.verified_contact;

  const fitRaw =
    indPts + svcPts + webPts + mktPts + autoPts + actPts + conPts;

  const businessFitScore = Math.min(100, Math.round((fitRaw / Math.max(1, fitMax)) * 100));

  const intentDenom = Math.max(1, engMax + intMax);
  const buyingIntentScore = Math.min(
    100,
    Math.round(((engPts + intPts) / intentDenom) * 100)
  );

  // Weighted total normalized cleanly to 0..100
  const totalPossible = fitMax + intentDenom;
  const totalScore = Math.min(
    100,
    Math.round(((fitRaw + engPts + intPts) / Math.max(1, totalPossible)) * 100)
  );

  const priorityTier = classifyPriorityTier(totalScore);
  const explanation = `Total ${totalScore}/100 (${priorityTier}) — Business Fit ${businessFitScore}/100 vs Buying Intent ${buyingIntentScore}/100.`;

  return {
    totalScore,
    businessFitScore,
    buyingIntentScore,
    priorityTier,
    factorBreakdown: breakdown,
    explanation,
  };
}
