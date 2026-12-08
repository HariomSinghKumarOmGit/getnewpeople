import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type { AIProviderType, LeadRecord } from "@/types/agencyos";
import type { WebsiteInspectionResult } from "@/lib/services/website-inspector";

export const ResearchOutputSchema = z.object({
  websiteQualitySummary: z.string(),
  socialPresenceSummary: z.string(),
  brandingConsistencySummary: z.string(),
  businessPositioning: z.string(),
  verifiedFindings: z.array(z.string()),
  assumptions: z.array(z.string()),
  marketingOpportunities: z.array(z.string()),
  automationOpportunities: z.array(z.string()),
  recommendedServices: z.array(z.string()),
});

export type StructuredResearchOutput = z.infer<typeof ResearchOutputSchema>;

export const OutreachDraftSchema = z.object({
  subject: z.string(),
  body: z.string(),
  personalizationEvidence: z.array(z.string()),
});

export const QualificationExtractSchema = z.object({
  businessType: z.string(),
  requestedService: z.string(),
  hasExistingWebsite: z.boolean().nullable(),
  mainRequirement: z.string(),
  budgetRange: z.string(),
  budgetCurrency: z.string(),
  timeline: z.string(),
  decisionMakerStatus: z.enum(["yes", "influencer", "no", "unknown"]),
  interestLevel: z.enum(["high", "medium", "low", "declined", "human_requested"]),
  objections: z.array(z.string()),
  preferredMeetingTime: z.string(),
  nextAction: z.string(),
  summary: z.string(),
});

export interface AIConfigInput {
  provider: AIProviderType;
  geminiApiKey?: string;
  geminiModel?: string;
  ollamaBaseUrl?: string;
  ollamaModel?: string;
  openaiApiKey?: string;
  openaiModel?: string;
}

async function callOllamaJson(
  baseUrl: string,
  model: string,
  prompt: string
): Promise<unknown> {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/api/chat`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content:
            "You are a concise, factual B2B agency analyst. Return valid JSON only. Never invent missing business contacts or claim unverified defects.",
        },
        { role: "user", content: prompt },
      ],
      format: "json",
      stream: false,
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as { message?: { content?: string } };
  const text = data.message?.content;
  if (!text) throw new Error("Ollama returned empty JSON content");
  return JSON.parse(text);
}

async function callGeminiJson(
  apiKey: string,
  model: string,
  prompt: string,
  schema: Record<string, unknown>
): Promise<unknown> {
  const ai = new GoogleGenAI({ apiKey });
  const interaction = await ai.interactions.create({
    model: model || "gemini-4-hydrogen",
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema,
    },
  });
  const text = interaction.output_text;
  if (!text) throw new Error("Gemini returned empty output_text");
  return JSON.parse(text);
}

async function callOpenAiJson(
  apiKey: string,
  model: string,
  prompt: string
): Promise<unknown> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are a factual B2B digital agency analyst. Return strict JSON only. Never fabricate facts.",
        },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`OpenAI returned HTTP ${res.status}`);
  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("OpenAI returned empty content");
  return JSON.parse(content);
}

export async function runStructuredJson<T>(
  config: AIConfigInput,
  prompt: string,
  schema: Record<string, unknown>,
  zodSchema: z.ZodType<T>,
  heuristicFallback: () => T
): Promise<{ data: T; usedProvider: AIProviderType; usedModel: string; fallbackReason?: string }> {
  const provider = config.provider || "local_heuristic";

  if (provider === "ollama") {
    const baseUrl = config.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
    const model = config.ollamaModel || process.env.OLLAMA_MODEL || "llama3.2";
    try {
      const raw = await callOllamaJson(baseUrl, model, prompt);
      return { data: zodSchema.parse(raw), usedProvider: "ollama", usedModel: model };
    } catch (err) {
      return {
        data: heuristicFallback(),
        usedProvider: "local_heuristic",
        usedModel: "deterministic-v1",
        fallbackReason: `Ollama unavailable (${err instanceof Error ? err.message : "error"}); used local deterministic engine.`,
      };
    }
  }

  if (provider === "gemini") {
    const apiKey = config.geminiApiKey || process.env.GEMINI_API_KEY;
    const model = config.geminiModel || process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    if (apiKey) {
      try {
        const raw = await callGeminiJson(apiKey, model, prompt, schema);
        return { data: zodSchema.parse(raw), usedProvider: "gemini", usedModel: model };
      } catch (err) {
        return {
          data: heuristicFallback(),
          usedProvider: "local_heuristic",
          usedModel: "deterministic-v1",
          fallbackReason: `Gemini API failed (${err instanceof Error ? err.message : "error"}); used local deterministic engine.`,
        };
      }
    }
  }

  if (provider === "openai") {
    const apiKey = config.openaiApiKey || process.env.OPENAI_API_KEY;
    const model = config.openaiModel || process.env.OPENAI_MODEL || "gpt-4o-mini";
    if (apiKey) {
      try {
        const raw = await callOpenAiJson(apiKey, model, prompt);
        return { data: zodSchema.parse(raw), usedProvider: "openai", usedModel: model };
      } catch (err) {
        return {
          data: heuristicFallback(),
          usedProvider: "local_heuristic",
          usedModel: "deterministic-v1",
          fallbackReason: `OpenAI API failed (${err instanceof Error ? err.message : "error"}); used local deterministic engine.`,
        };
      }
    }
  }

  return {
    data: heuristicFallback(),
    usedProvider: "local_heuristic",
    usedModel: "deterministic-v1",
  };
}

export async function generateBusinessResearchReport(
  lead: LeadRecord,
  inspection: WebsiteInspectionResult,
  config: AIConfigInput
) {
  const prompt = `Analyze this business strictly from verified telemetry without inventing missing facts or claiming unproven problems.
Business: ${lead.businessName}
Industry: ${lead.industry}
Location: ${lead.city}, ${lead.state || ""}, ${lead.country}
Website URL: ${lead.websiteUrl || "None"}
Instagram: ${lead.instagramUrl || inspection.extractedSocials.instagramUrl || "None"}
Facebook: ${lead.facebookUrl || inspection.extractedSocials.facebookUrl || "None"}
LinkedIn: ${lead.linkedinUrl || inspection.extractedSocials.linkedinUrl || "None"}
Rating: ${lead.rating ?? "Unknown"} (${lead.reviewCount} reviews)
Technical Inspection:
- Reachable: ${inspection.websiteReachable} (HTTP ${inspection.httpStatus ?? "N/A"})
- HTTPS: ${inspection.httpsEnabled}
- Load time ms: ${inspection.loadTimeMs ?? "N/A"}
- Mobile viewport tag: ${inspection.mobileViewport}
- Title: ${inspection.title || "N/A"}
- Meta description: ${inspection.metaDescription || "None"}
- Contact form detected: ${inspection.hasContactForm}
- Verified technical findings: ${JSON.stringify(inspection.verifiedFindings)}

Return JSON with keys: websiteQualitySummary, socialPresenceSummary, brandingConsistencySummary, businessPositioning, verifiedFindings, assumptions, marketingOpportunities, automationOpportunities, recommendedServices.`;

  const jsonSchema = {
    type: "object",
    properties: {
      websiteQualitySummary: { type: "string" },
      socialPresenceSummary: { type: "string" },
      brandingConsistencySummary: { type: "string" },
      businessPositioning: { type: "string" },
      verifiedFindings: { type: "array", items: { type: "string" } },
      assumptions: { type: "array", items: { type: "string" } },
      marketingOpportunities: { type: "array", items: { type: "string" } },
      automationOpportunities: { type: "array", items: { type: "string" } },
      recommendedServices: { type: "array", items: { type: "string" } },
    },
    required: [
      "websiteQualitySummary",
      "socialPresenceSummary",
      "brandingConsistencySummary",
      "businessPositioning",
      "verifiedFindings",
      "assumptions",
      "marketingOpportunities",
      "automationOpportunities",
      "recommendedServices",
    ],
  };

  return runStructuredJson(config, prompt, jsonSchema, ResearchOutputSchema, () => {
    const hasSite = Boolean(lead.websiteUrl);
    const hasSocial = Boolean(
      lead.instagramUrl ||
        inspection.extractedSocials.instagramUrl ||
        lead.facebookUrl ||
        inspection.extractedSocials.facebookUrl
    );
    const recommended: string[] = [];
    const mktOpps: string[] = [];
    const autoOpps: string[] = [];

    if (!hasSite) {
      recommended.push("Website Development", "SEO Services");
      mktOpps.push("Launch an authoritative conversion-focused website for organic & map-pack discovery.");
    } else if (!inspection.websiteReachable || !inspection.httpsEnabled || !inspection.mobileViewport || (inspection.loadTimeMs ?? 0) > 1800) {
      recommended.push("Website Redesign");
      mktOpps.push("Modernize mobile layout, TLS/speed baseline, and prominent consultation CTAs.");
    } else {
      recommended.push("Website Redesign");
      mktOpps.push("Conversion-focused service landing pages tailored to high-intent local searches.");
    }

    recommended.push("Social Media Marketing");
    if (!hasSocial) {
      mktOpps.push("Establish consistent Instagram & LinkedIn/Facebook presence with local proof.");
    } else {
      mktOpps.push("Turn existing social profile traffic into booked consultations via Reels + lead magnets.");
    }

    if (!inspection.hasContactForm) {
      recommended.push("AI & Business Automation");
      autoOpps.push("Add automated inquiry capture + instant WhatsApp/email confirmation synced to calendar.");
    } else {
      autoOpps.push("Automate post-inquiry follow-ups and qualification routing to prevent lead drop-off.");
    }

    const websiteQualitySummary = !hasSite
      ? "No official website URL is attached to this business listing."
      : inspection.websiteReachable
        ? `Live site (${inspection.httpStatus}) responded in ${inspection.loadTimeMs ?? "?"}ms; HTTPS=${inspection.httpsEnabled ? "Yes" : "No"}, mobile viewport=${inspection.mobileViewport ? "Yes" : "Missing"}.`
        : "Website URL was provided, but live verification could not reach the homepage.";

    const socialPresenceSummary = hasSocial
      ? "Social profile URL detected on record or homepage; evaluate posting cadence manually before outreach."
      : "No public social media profile extracted from listing or homepage HTML.";

    return {
      websiteQualitySummary,
      socialPresenceSummary,
      brandingConsistencySummary:
        hasSite && hasSocial
          ? "Website and social URLs exist; align messaging around primary conversion offers."
          : "Brand touchpoints are fragmented across map listing and missing digital channels.",
      businessPositioning: `${lead.category || lead.industry} operating in ${lead.city}, ${lead.country}.`,
      verifiedFindings: inspection.verifiedFindings,
      assumptions: [
        ...inspection.assumptions,
        "Opportunity recommendations assume the business is actively seeking new client inquiries.",
      ],
      marketingOpportunities: mktOpps,
      automationOpportunities: autoOpps,
      recommendedServices: Array.from(new Set(recommended)),
    };
  });
}

export async function generatePersonalizedOutreach(
  lead: LeadRecord,
  channel: "email" | "whatsapp" | "phone_callback" | "contact_form",
  verifiedFacts: string[],
  opportunities: string[],
  agencyName: string,
  config: AIConfigInput
) {
  const prompt = `Draft a respectful, truthful ${channel} outreach message on behalf of ${agencyName}.
Rules:
- Reference ONLY verified facts listed below.
- Never invent familiarity, fake urgency, false audits, or guaranteed ROI.
- Include a clear, polite opt-out line.
Business: ${lead.businessName} (${lead.city}, ${lead.country})
Contact: ${lead.primaryContact?.contactName || "Team"}
Verified observations: ${JSON.stringify(verifiedFacts)}
Opportunities: ${JSON.stringify(opportunities)}
Return JSON with keys: subject, body, personalizationEvidence.`;

  const jsonSchema = {
    type: "object",
    properties: {
      subject: { type: "string" },
      body: { type: "string" },
      personalizationEvidence: { type: "array", items: { type: "string" } },
    },
    required: ["subject", "body", "personalizationEvidence"],
  };

  return runStructuredJson(config, prompt, jsonSchema, OutreachDraftSchema, () => {
    const contactFirst = lead.primaryContact?.contactName?.split(" ")[0] || "Team";
    const factLine =
      verifiedFacts[0] ||
      `your listing in ${lead.city} (${lead.industry})`;
    const oppLine =
      opportunities[0] ||
      "improving mobile inquiry conversion and consistent social media lead flow";

    const subject = `Website & growth ideas for ${lead.businessName.replace(/^\[DEMO\]\s*/i, "")}`;
    const body =
      channel === "whatsapp"
        ? `Hi ${contactFirst}, this is ${agencyName}. Reaching out regarding ${lead.businessName.replace(/^\[DEMO\]\s*/i, "")} in ${lead.city} — we noticed ${factLine}. Would you be open to a brief 2-minute overview on ${oppLine}? Reply STOP anytime to opt out.`
        : `Hi ${contactFirst},\n\nI was reviewing ${lead.businessName.replace(/^\[DEMO\]\s*/i, "")} in ${lead.city} and noted ${factLine}.\n\nBased on what is publicly visible, our team sees a practical opportunity around ${oppLine}.\n\nIf you are open to it, I can send a brief walkthrough or share available times for a short 20-minute consultation—no pressure either way.\n\nBest,\n${agencyName}\n\n---\nIf you prefer not to hear from us again, simply reply STOP or "unsubscribe" and we will suppress future outreach immediately.`;

    return {
      subject,
      body,
      personalizationEvidence: verifiedFacts.slice(0, 3),
    };
  });
}

export async function extractQualificationFromTranscript(
  lead: LeadRecord,
  transcriptText: string,
  config: AIConfigInput
) {
  const prompt = `Extract structured sales qualification fields strictly from this call transcript. Do not fabricate answers not stated in the transcript.
Business: ${lead.businessName} (${lead.industry}, ${lead.country}, currency ${lead.marketCurrency})
Transcript:
${transcriptText}

Return JSON with keys: businessType, requestedService, hasExistingWebsite, mainRequirement, budgetRange, budgetCurrency, timeline, decisionMakerStatus (yes|influencer|no|unknown), interestLevel (high|medium|low|declined|human_requested), objections, preferredMeetingTime, nextAction, summary.`;

  const jsonSchema = {
    type: "object",
    properties: {
      businessType: { type: "string" },
      requestedService: { type: "string" },
      hasExistingWebsite: { type: ["boolean", "null"] },
      mainRequirement: { type: "string" },
      budgetRange: { type: "string" },
      budgetCurrency: { type: "string" },
      timeline: { type: "string" },
      decisionMakerStatus: { type: "string", enum: ["yes", "influencer", "no", "unknown"] },
      interestLevel: { type: "string", enum: ["high", "medium", "low", "declined", "human_requested"] },
      objections: { type: "array", items: { type: "string" } },
      preferredMeetingTime: { type: "string" },
      nextAction: { type: "string" },
      summary: { type: "string" },
    },
    required: [
      "businessType",
      "requestedService",
      "hasExistingWebsite",
      "mainRequirement",
      "budgetRange",
      "budgetCurrency",
      "timeline",
      "decisionMakerStatus",
      "interestLevel",
      "objections",
      "preferredMeetingTime",
      "nextAction",
      "summary",
    ],
  };

  return runStructuredJson(config, prompt, jsonSchema, QualificationExtractSchema, () => {
    const lower = transcriptText.toLowerCase();
    const declined =
      lower.includes("not interested") ||
      lower.includes("don't call") ||
      lower.includes("stop calling") ||
      lower.includes("no thanks");
    const wantsHuman =
      lower.includes("human") ||
      lower.includes("real person") ||
      lower.includes("representative");

    const services: string[] = [];
    if (lower.includes("redesign") || lower.includes("website")) services.push("Website Development / Redesign");
    if (lower.includes("social") || lower.includes("instagram") || lower.includes("reels")) services.push("Social Media Marketing");
    if (lower.includes("seo")) services.push("SEO Services");
    if (lower.includes("automat") || lower.includes("crm") || lower.includes("whatsapp")) services.push("AI & Business Automation");
    const requestedService = services.length ? services.join(" + ") : "Website & Marketing Consultation";

    const budgetMatch =
      transcriptText.match(/(?:₹|Rs\.?|INR|\$|USD|£|AED)\s?[\d,]+(?:\s*[-–to]+\s*(?:₹|Rs\.?|INR|\$|USD|£|AED)?\s?[\d,]+)?/i);

    const timelineMatch =
      transcriptText.match(/(?:within\s+\d+\s+(?:days|weeks|months)|this\s+(?:week|month)|next\s+month|immediately|asap|right\s+away)/i);

    const isDecisionMaker =
      lower.includes("decision maker") ||
      lower.includes("i decide") ||
      lower.includes("founder") ||
      lower.includes("owner") ||
      lower.includes("partner") ||
      lower.includes("my call") ||
      lower.includes("yes i am");

    const decisionMakerStatus: "yes" | "unknown" = isDecisionMaker ? "yes" : "unknown";

    const interestLevel: "high" | "medium" | "low" | "declined" | "human_requested" = declined
      ? "declined"
      : wantsHuman
        ? "human_requested"
        : lower.includes("schedule") || lower.includes("book") || lower.includes("interested") || Boolean(budgetMatch)
          ? "high"
          : "medium";

    const nextAction = declined
      ? "Respect decline; do not push meeting"
      : wantsHuman
        ? "Route to human strategist for follow-up"
        : interestLevel === "high"
          ? "Offer Google Calendar slots & confirm consultation"
          : "Send summary via permitted channel";

    return {
      businessType: lead.industry,
      requestedService,
      hasExistingWebsite: Boolean(lead.websiteUrl),
      mainRequirement: `${requestedService} inquiry discussed during permitted qualification call.`,
      budgetRange: budgetMatch ? budgetMatch[0] : "Not specified on call",
      budgetCurrency: lead.marketCurrency,
      timeline: timelineMatch ? timelineMatch[0] : "Not specified",
      decisionMakerStatus,
      interestLevel,
      objections: declined ? ["Prospect declined consultation"] : [],
      preferredMeetingTime: lower.includes("tomorrow")
        ? "Tomorrow (confirm exact slot)"
        : "Pending slot confirmation",
      nextAction,
      summary: `${lead.businessName.replace(/^\[DEMO\]\s*/i, "")} — Service: ${requestedService}; Budget: ${budgetMatch ? budgetMatch[0] : "TBD"}; Decision Maker: ${isDecisionMaker ? "Yes" : "Unknown"}; Interest: ${interestLevel}.`,
    };
  });
}

export async function checkOllamaHealth(baseUrl?: string): Promise<{
  reachable: boolean;
  models: string[];
  error?: string;
}> {
  const endpoint = (baseUrl || process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  try {
    const res = await fetch(`${endpoint}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) {
      return { reachable: false, models: [], error: `HTTP ${res.status}` };
    }
    const payload = (await res.json()) as { models?: Array<{ name: string }> };
    return {
      reachable: true,
      models: (payload.models || []).map((m) => m.name),
    };
  } catch (err) {
    return {
      reachable: false,
      models: [],
      error: err instanceof Error ? err.message : "Not running locally",
    };
  }
}
