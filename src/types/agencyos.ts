export const PIPELINE_STAGES = [
  "Discovered",
  "Researched",
  "Ready for Outreach",
  "Outreach Sent",
  "Responded",
  "Interested",
  "Qualification Pending",
  "Qualified",
  "Meeting Scheduled",
  "Meeting Completed",
  "Proposal Sent",
  "Negotiation",
  "Won",
  "Lost",
  "Not Interested",
  "Opted Out",
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const TARGET_INDUSTRIES = [
  "Real Estate Agencies",
  "Dental Clinics",
  "Hospitals & Clinics",
  "Restaurants & Cafes",
  "Gyms & Fitness Studios",
  "Hotels & Resorts",
  "Educational Institutions",
  "Interior Designers",
  "Construction Companies",
  "Local Service Businesses",
  "E-commerce Brands",
] as const;

export const AGENCY_SERVICES = [
  {
    id: "website_development",
    label: "Website Development",
    primary: true,
    pitch: "High-converting responsive web applications & landing pages",
  },
  {
    id: "website_redesign",
    label: "Website Redesign",
    primary: true,
    pitch: "Modern UX refresh, speed optimization, and mobile conversion upgrade",
  },
  {
    id: "social_media_marketing",
    label: "Social Media Marketing",
    primary: true,
    pitch: "Reels/short-form strategy, consistent brand calendar, and paid amplification",
  },
  {
    id: "seo_services",
    label: "SEO Services",
    primary: false,
    pitch: "Local map-pack rankings, technical SEO, and intent landing pages",
  },
  {
    id: "ai_automation",
    label: "AI & Business Automation",
    primary: false,
    pitch: "Instant lead routing, WhatsApp/CRM workflows, and AI inquiry capture",
  },
  {
    id: "lead_generation",
    label: "Lead Generation & Ads",
    primary: false,
    pitch: "Meta & Google lead funnels integrated with appointment booking",
  },
] as const;

export const MARKET_PRESETS = [
  {
    code: "IN",
    label: "India (INR / IST)",
    country: "India",
    currency: "INR",
    symbol: "₹",
    timezone: "Asia/Kolkata",
    compliance: "TRAI / DLT / DND Consent Required",
    sampleCities: [
      { city: "Noida", state: "Uttar Pradesh" },
      { city: "Bengaluru", state: "Karnataka" },
      { city: "Mumbai", state: "Maharashtra" },
      { city: "Gurugram", state: "Haryana" },
      { city: "Pune", state: "Maharashtra" },
    ],
  },
  {
    code: "US",
    label: "United States (USD / EST)",
    country: "United States",
    currency: "USD",
    symbol: "$",
    timezone: "America/New_York",
    compliance: "TCPA & CAN-SPAM Consent Rules",
    sampleCities: [
      { city: "Austin", state: "Texas" },
      { city: "Miami", state: "Florida" },
      { city: "New York", state: "New York" },
      { city: "Scottsdale", state: "Arizona" },
    ],
  },
  {
    code: "GB",
    label: "United Kingdom (GBP / GMT)",
    country: "United Kingdom",
    currency: "GBP",
    symbol: "£",
    timezone: "Europe/London",
    compliance: "UK GDPR & PECR B2B Rules",
    sampleCities: [
      { city: "London", state: "England" },
      { city: "Manchester", state: "England" },
    ],
  },
  {
    code: "AE",
    label: "UAE / Dubai (AED / GST)",
    country: "United Arab Emirates",
    currency: "AED",
    symbol: "AED ",
    timezone: "Asia/Dubai",
    compliance: "TDRA Commercial Messaging Rules",
    sampleCities: [{ city: "Dubai", state: "Dubai" }],
  },
  {
    code: "AU",
    label: "Australia (AUD / AEST)",
    country: "Australia",
    currency: "AUD",
    symbol: "A$",
    timezone: "Australia/Sydney",
    compliance: "Spam Act 2003 & DNCR Rules",
    sampleCities: [
      { city: "Sydney", state: "New South Wales" },
      { city: "Melbourne", state: "Victoria" },
    ],
  },
] as const;

export type MarketCode = (typeof MARKET_PRESETS)[number]["code"];

export type AIProviderType = "local_heuristic" | "ollama" | "gemini" | "openai";

export type PriorityTier =
  | "High priority"
  | "Potential opportunity"
  | "Needs further research"
  | "Low priority";

export type ConsentStatus =
  | "unknown"
  | "permitted_b2b"
  | "opted_in"
  | "callback_requested"
  | "opted_out"
  | "dnd_blocked";

export type AppointmentStatus =
  | "confirmed"
  | "awaiting_confirmation"
  | "completed"
  | "cancelled"
  | "no_response"
  | "reschedule_requested"
  | "no_show";

export interface ScoringWeights {
  industry_relevance: number;
  service_compatibility: number;
  website_opportunity: number;
  marketing_opportunity: number;
  automation_opportunity: number;
  business_activity: number;
  verified_contact: number;
  engagement: number;
  buying_intent: number;
}

export interface DailyTargets {
  qualified_prospects: number;
  confirmed_consultations: number;
  completed_meetings: number;
}

export interface SessionUser {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: "owner" | "admin" | "sdr" | "viewer";
  authMode: "local" | "supabase";
}

export interface LeadContact {
  id: string;
  leadId: string;
  contactName: string | null;
  roleTitle: string | null;
  email: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  whatsappNumber: string | null;
  source: string;
  isPrimary: boolean;
  isVerified: boolean;
  dndChecked: boolean;
  dndStatus: "unchecked" | "clear" | "dnd_registered" | "exempt_opt_in";
}

export interface BusinessResearchReport {
  id: string;
  leadId: string;
  aiProvider: AIProviderType;
  aiModel: string;
  websiteReachable: boolean;
  httpStatus: number | null;
  httpsEnabled: boolean;
  loadTimeMs: number | null;
  mobileViewport: boolean;
  robotsTxtAllowed: boolean;
  websiteQualitySummary: string;
  socialPresenceSummary: string;
  brandingConsistencySummary: string;
  businessPositioning: string;
  verifiedFindings: string[];
  assumptions: string[];
  marketingOpportunities: string[];
  automationOpportunities: string[];
  recommendedServices: string[];
  createdAt: string;
}

export interface LeadScoreRecord {
  id: string;
  leadId: string;
  totalScore: number;
  businessFitScore: number;
  buyingIntentScore: number;
  priorityTier: PriorityTier;
  factorBreakdown: Record<string, { points: number; max: number; reason: string }>;
  explanation: string;
  scoredBy: string;
  createdAt: string;
}

export interface LeadRecord {
  id: string;
  organizationId: string;
  discoveryRunId: string | null;
  externalPlaceId: string | null;
  businessName: string;
  industry: string;
  category: string | null;
  country: string;
  countryCode: string;
  state: string | null;
  city: string;
  address: string | null;
  normalizedDomain: string | null;
  websiteUrl: string | null;
  googleMapsUrl: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  linkedinUrl: string | null;
  rating: number | null;
  reviewCount: number;
  businessSize: string | null;
  businessStatus: string;
  sourceProvider: string;
  fieldSources: Record<string, string>;
  consentStatus: ConsentStatus;
  consentRecordedAt: string | null;
  pipelineStage: PipelineStage;
  marketCurrency: string;
  timezone: string;
  estimatedDealValue: number;
  collectedRevenue?: number;
  isDemo: boolean;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
  primaryContact?: LeadContact | null;
  latestResearch?: BusinessResearchReport | null;
  latestScore?: LeadScoreRecord | null;
}

export interface OutreachCampaignRecord {
  id: string;
  name: string;
  targetIndustry: string | null;
  targetMarket: string;
  channel: "email" | "whatsapp" | "phone_callback" | "contact_form";
  status: "draft" | "awaiting_approval" | "active" | "paused" | "completed";
  requiresManualApproval: boolean;
  approvedAt: string | null;
  sequenceSteps: Array<{ day: number; label: string; templateHint: string }>;
  createdAt: string;
}

export interface OutreachMessageRecord {
  id: string;
  campaignId: string | null;
  leadId: string;
  businessName?: string;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  stepNumber: number;
  channel: "email" | "whatsapp" | "phone_callback" | "contact_form";
  subject: string | null;
  body: string;
  personalizationEvidence: string[];
  approvalStatus: "pending_approval" | "approved" | "rejected";
  deliveryStatus:
    | "draft"
    | "queued"
    | "sent"
    | "delivered"
    | "replied"
    | "positive_reply"
    | "negative_reply"
    | "opted_out"
    | "bounced"
    | "blocked_suppression"
    | "failed";
  providerMessageId: string | null;
  errorMessage: string | null;
  scheduledFor: string | null;
  sentAt: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface ConversationMessage {
  id: string;
  leadId: string;
  businessName?: string;
  channel: "email" | "whatsapp" | "phone" | "web_form";
  direction: "outbound" | "inbound" | "system";
  senderLabel: string;
  subject: string | null;
  messageText: string;
  sentiment: "positive" | "neutral" | "negative" | "opt_out" | "callback_requested";
  requiresAction: boolean;
  createdAt: string;
}

export interface CallQualificationRecord {
  id: string;
  leadId: string;
  businessName?: string;
  callSessionId: string | null;
  provider: string;
  callStatus: string;
  consentVerified: boolean;
  businessType: string | null;
  requestedService: string | null;
  hasExistingWebsite: boolean | null;
  mainRequirement: string | null;
  budgetRange: string | null;
  budgetCurrency: string;
  timeline: string | null;
  decisionMakerStatus: "yes" | "influencer" | "no" | "unknown" | null;
  interestLevel: "high" | "medium" | "low" | "declined" | "human_requested";
  objections: string[];
  preferredMeetingTime: string | null;
  nextAction: string | null;
  summary: string;
  aiProvider: string;
  transcriptText?: string | null;
  transcriptTurns?: Array<{ role: "assistant" | "prospect"; text: string; timestamp: string }>;
  retentionDays?: number;
  transcriptDeleted?: boolean;
  createdAt: string;
}

export interface CalendarSettings {
  id: string;
  provider: "google_calendar" | "local_ics";
  accountEmail: string | null;
  calendarId: string;
  workingDays: number[];
  workingHoursStart: string;
  workingHoursEnd: string;
  meetingDurationMinutes: number;
  bufferMinutes: number;
  breakWindows: Array<{ start: string; end: string }>;
  minNoticeHours: number;
  maxBookingsPerDay: number;
  timezone: string;
  status: "connected" | "disconnected" | "error";
  lastSyncedAt: string | null;
}

export interface AppointmentRecord {
  id: string;
  leadId: string;
  businessName?: string;
  qualificationId: string | null;
  prospectName: string;
  prospectEmail: string | null;
  prospectPhone: string | null;
  meetingType: string;
  startTime: string;
  endTime: string;
  prospectTimezone: string;
  status: AppointmentStatus;
  prospectAgreed: boolean;
  googleEventId: string | null;
  meetingLink: string | null;
  notes: string | null;
  reminderSent: boolean;
  createdAt: string;
}

export interface ProposalRecord {
  id: string;
  leadId: string;
  businessName?: string;
  title: string;
  services: string[];
  amount: number;
  currency: string;
  status: "draft" | "sent" | "negotiating" | "accepted" | "declined";
  validUntil: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ActivityRecord {
  id: string;
  leadId: string;
  activityType: string;
  title: string;
  description: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface IntegrationStatusRecord {
  provider: string;
  displayName: string;
  category: "ai" | "discovery" | "calendar" | "messaging" | "telephony" | "database";
  status: "connected" | "configured" | "disconnected" | "error";
  isFreeOption: boolean;
  usageCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  maskedConfig: Record<string, string>;
  docsNote: string;
}

export interface AutomationWorkflowRecord {
  id: string;
  name: string;
  triggerEvent: string;
  actionType: string;
  config: Record<string, unknown>;
  isEnabled: boolean;
  runCount: number;
  lastRunAt: string | null;
}

export interface BackgroundJobRecord {
  id: string;
  jobType: string;
  payload: Record<string, unknown>;
  status: "queued" | "running" | "completed" | "failed";
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  scheduledAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export function formatMoney(amount: number, currency = "INR"): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  try {
    const locale = currency === "INR" ? "en-IN" : "en-US";
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(safeAmount);
  } catch {
    return `${currency} ${Math.round(safeAmount).toLocaleString()}`;
  }
}

export function formatDateTime(
  raw: string | null | undefined,
  timeZone = "UTC"
): string {
  if (!raw) return "N/A";
  const normalized =
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
      ? raw.replace(" ", "T") + "Z"
      : raw;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return raw;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export function toUsdEquivalent(amount: number, currency: string): number {
  const rates: Record<string, number> = {
    USD: 1,
    INR: 0.0118,
    GBP: 1.27,
    EUR: 1.08,
    AED: 0.272,
    AUD: 0.65,
  };
  return Math.round(amount * (rates[currency] ?? 1));
}
