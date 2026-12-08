import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { decryptJson, encryptJson, maskSecret } from "@/lib/auth/crypto";
import { DEFAULT_ADMIN_ID, DEFAULT_ORG_ID, ensureBootstrapData, seedDemoWorkspace } from "@/lib/db/seed";
import { getSqliteDb } from "@/lib/db/sqlite";
import type { AIConfigInput } from "@/lib/ai/provider";
import type { DiscoveredBusinessCandidate } from "@/lib/services/discovery";
import { deduplicateCandidates } from "@/lib/services/discovery";
import { normalizeDomain, normalizePhone } from "@/lib/services/dedup";
import { computeLeadScore, DEFAULT_SCORING_WEIGHTS } from "@/lib/services/scoring";
import { inspectOfficialWebsite } from "@/lib/services/website-inspector";
import { generateBusinessResearchReport } from "@/lib/ai/provider";
import {
  PIPELINE_STAGES,
  toUsdEquivalent,
  type ActivityRecord,
  type AIProviderType,
  type AppointmentRecord,
  type AppointmentStatus,
  type AuditLogRecord,
  type AutomationWorkflowRecord,
  type BackgroundJobRecord,
  type BusinessResearchReport,
  type CalendarSettings,
  type CallQualificationRecord,
  type ConsentStatus,
  type ConversationMessage,
  type DailyTargets,
  type IntegrationStatusRecord,
  type LeadContact,
  type LeadRecord,
  type LeadScoreRecord,
  type OutreachCampaignRecord,
  type OutreachMessageRecord,
  type PipelineStage,
  type ProposalRecord,
  type ScoringWeights,
} from "@/types/agencyos";

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class AgencyRepository {
  private db: DatabaseSync;
  private orgId: string;

  constructor(db?: DatabaseSync, orgId = DEFAULT_ORG_ID) {
    this.db = db ?? getSqliteDb();
    this.orgId = orgId;
    ensureBootstrapData(this.db);
    if (!process.env.AGENCYOS_SKIP_DEMO_SEED) {
      seedDemoWorkspace(this.db);
    }
  }

  // =========================================================================
  // Organization & Scoring Rules
  // =========================================================================

  getOrganization() {
    const row = this.db
      .prepare("SELECT * FROM organizations WHERE id = ?")
      .get(this.orgId) as Record<string, unknown>;
    return {
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      primaryMarket: String(row.primary_market),
      defaultCurrency: String(row.default_currency),
      defaultTimezone: String(row.default_timezone),
      servicesOffered: parseJson<string[]>(row.services_offered, []),
      dailyTargets: parseJson<DailyTargets>(row.daily_targets, {
        qualified_prospects: 10,
        confirmed_consultations: 5,
        completed_meetings: 3,
      }),
      scoringRules: parseJson<ScoringWeights>(row.scoring_rules, DEFAULT_SCORING_WEIGHTS),
    };
  }

  updateOrganization(
    updates: Partial<{
      name: string;
      primaryMarket: string;
      defaultCurrency: string;
      defaultTimezone: string;
      servicesOffered: string[];
      dailyTargets: DailyTargets;
      scoringRules: ScoringWeights;
    }>,
    actorUserId?: string
  ) {
    const current = this.getOrganization();
    this.db
      .prepare(
        `UPDATE organizations
         SET name = ?, primary_market = ?, default_currency = ?, default_timezone = ?,
             services_offered = ?, daily_targets = ?, scoring_rules = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        updates.name ?? current.name,
        updates.primaryMarket ?? current.primaryMarket,
        updates.defaultCurrency ?? current.defaultCurrency,
        updates.defaultTimezone ?? current.defaultTimezone,
        JSON.stringify(updates.servicesOffered ?? current.servicesOffered),
        JSON.stringify(updates.dailyTargets ?? current.dailyTargets),
        JSON.stringify(updates.scoringRules ?? current.scoringRules),
        this.orgId
      );
    this.logAudit(actorUserId ?? null, "organization.updated", "organization", this.orgId, updates);
    return this.getOrganization();
  }

  // =========================================================================
  // Leads, Contacts & Deduplication
  // =========================================================================

  listLeads(filters?: {
    search?: string;
    stage?: string;
    industry?: string;
    countryCode?: string;
    tier?: string;
    includeDemo?: boolean;
  }): LeadRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM leads WHERE organization_id = ? ORDER BY datetime(last_activity_at) DESC, datetime(created_at) DESC`
      )
      .all(this.orgId) as Record<string, unknown>[];

    const contactsByLead = new Map<string, LeadContact>();
    const contactRows = this.db
      .prepare("SELECT * FROM lead_contacts WHERE organization_id = ? ORDER BY is_primary DESC")
      .all(this.orgId) as Record<string, unknown>[];
    for (const c of contactRows) {
      const lid = String(c.lead_id);
      if (!contactsByLead.has(lid)) {
        contactsByLead.set(lid, this.mapContact(c));
      }
    }

    const researchByLead = new Map<string, BusinessResearchReport>();
    const researchRows = this.db
      .prepare("SELECT * FROM business_research WHERE organization_id = ? ORDER BY datetime(created_at) DESC")
      .all(this.orgId) as Record<string, unknown>[];
    for (const r of researchRows) {
      const lid = String(r.lead_id);
      if (!researchByLead.has(lid)) {
        researchByLead.set(lid, this.mapResearch(r));
      }
    }

    const scoreByLead = new Map<string, LeadScoreRecord>();
    const scoreRows = this.db
      .prepare("SELECT * FROM lead_scores WHERE organization_id = ? ORDER BY datetime(created_at) DESC")
      .all(this.orgId) as Record<string, unknown>[];
    for (const s of scoreRows) {
      const lid = String(s.lead_id);
      if (!scoreByLead.has(lid)) {
        scoreByLead.set(lid, this.mapScore(s));
      }
    }

    const pipelineRows = this.db
      .prepare("SELECT lead_id, collected_revenue FROM sales_pipeline WHERE organization_id = ?")
      .all(this.orgId) as Array<{ lead_id: string; collected_revenue: number }>;
    const collectedByLead = new Map(pipelineRows.map((p) => [p.lead_id, Number(p.collected_revenue || 0)]));

    let leads = rows.map((r) => {
      const id = String(r.id);
      return {
        ...this.mapLeadBase(r),
        collectedRevenue: collectedByLead.get(id) ?? 0,
        primaryContact: contactsByLead.get(id) ?? null,
        latestResearch: researchByLead.get(id) ?? null,
        latestScore: scoreByLead.get(id) ?? null,
      };
    });

    if (filters?.includeDemo === false) {
      leads = leads.filter((l) => !l.isDemo);
    }
    if (filters?.stage && filters.stage !== "ALL") {
      leads = leads.filter((l) => l.pipelineStage === filters.stage);
    }
    if (filters?.industry && filters.industry !== "ALL") {
      leads = leads.filter((l) => l.industry === filters.industry);
    }
    if (filters?.countryCode && filters.countryCode !== "ALL") {
      leads = leads.filter((l) => l.countryCode === filters.countryCode);
    }
    if (filters?.tier && filters.tier !== "ALL") {
      leads = leads.filter((l) => l.latestScore?.priorityTier === filters.tier);
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      leads = leads.filter((l) => {
        const hay = [
          l.businessName,
          l.city,
          l.state,
          l.country,
          l.websiteUrl,
          l.primaryContact?.email,
          l.primaryContact?.phone,
          l.primaryContact?.contactName,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }

    return leads;
  }

  getLeadDetail(leadId: string) {
    const row = this.db
      .prepare("SELECT * FROM leads WHERE id = ? AND organization_id = ?")
      .get(leadId, this.orgId) as Record<string, unknown> | undefined;
    if (!row) return null;

    const contacts = (
      this.db
        .prepare("SELECT * FROM lead_contacts WHERE lead_id = ? AND organization_id = ? ORDER BY is_primary DESC")
        .all(leadId, this.orgId) as Record<string, unknown>[]
    ).map((c) => this.mapContact(c));

    const researchHistory = (
      this.db
        .prepare("SELECT * FROM business_research WHERE lead_id = ? AND organization_id = ? ORDER BY datetime(created_at) DESC")
        .all(leadId, this.orgId) as Record<string, unknown>[]
    ).map((r) => this.mapResearch(r));

    const scoreHistory = (
      this.db
        .prepare("SELECT * FROM lead_scores WHERE lead_id = ? AND organization_id = ? ORDER BY datetime(created_at) DESC")
        .all(leadId, this.orgId) as Record<string, unknown>[]
    ).map((s) => this.mapScore(s));

    const activities = (
      this.db
        .prepare("SELECT * FROM activities WHERE lead_id = ? AND organization_id = ? ORDER BY datetime(created_at) DESC")
        .all(leadId, this.orgId) as Record<string, unknown>[]
    ).map((a) => this.mapActivity(a));

    const outreach = this.listOutreachMessages({ leadId });
    const conversations = this.listConversations({ leadId });
    const appointments = this.listAppointments({ leadId });
    const qualifications = this.listQualifications({ leadId });
    const proposals = this.listProposals({ leadId });

    const lead: LeadRecord = {
      ...this.mapLeadBase(row),
      primaryContact: contacts[0] ?? null,
      latestResearch: researchHistory[0] ?? null,
      latestScore: scoreHistory[0] ?? null,
    };

    return {
      lead,
      contacts,
      researchHistory,
      scoreHistory,
      activities,
      outreach,
      conversations,
      appointments,
      qualifications,
      proposals,
    };
  }

  ingestDiscoveredLeads(
    candidates: DiscoveredBusinessCandidate[],
    meta: {
      provider: "google_places" | "openstreetmap" | "csv_import" | "opt_in_form";
      country: string;
      state?: string;
      city: string;
      industry: string;
      keywords?: string;
      filters?: Record<string, unknown>;
      quotaUsed?: number;
      actorUserId?: string;
      consentStatus?: ConsentStatus;
      contactName?: string | null;
      estimatedDealValue?: number;
    }
  ): { runId: string; insertedIds: string[]; duplicateCount: number } {
    const existingRows = this.db
      .prepare(
        `SELECT l.external_place_id, l.normalized_domain, l.business_name, l.city, lc.normalized_phone
         FROM leads l
         LEFT JOIN lead_contacts lc ON lc.lead_id = l.id AND lc.is_primary = 1
         WHERE l.organization_id = ?`
      )
      .all(this.orgId) as Array<{
      external_place_id: string | null;
      normalized_domain: string | null;
      business_name: string;
      city: string;
      normalized_phone: string | null;
    }>;

    const existingForDedup = existingRows.map((r) => ({
      externalPlaceId: r.external_place_id,
      normalizedDomain: r.normalized_domain,
      normalizedPhone: r.normalized_phone,
      businessName: r.business_name,
      city: r.city,
    }));

    const { unique, duplicateCount } = deduplicateCandidates(candidates, existingForDedup);

    const runId = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO discovery_runs (
          id, organization_id, provider, country, state, city, industry, keywords, filters,
          status, discovered_count, deduplicated_count, quota_used, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
      )
      .run(
        runId,
        this.orgId,
        meta.provider,
        meta.country,
        meta.state || null,
        meta.city,
        meta.industry,
        meta.keywords || null,
        JSON.stringify(meta.filters || {}),
        candidates.length,
        unique.length,
        meta.quotaUsed || 0,
        meta.actorUserId || null
      );

    const insertedIds: string[] = [];
    const currencyByCountry: Record<string, { currency: string; tz: string; defaultDeal: number }> = {
      IN: { currency: "INR", tz: "Asia/Kolkata", defaultDeal: 75000 },
      US: { currency: "USD", tz: "America/New_York", defaultDeal: 3500 },
      GB: { currency: "GBP", tz: "Europe/London", defaultDeal: 2800 },
      AE: { currency: "AED", tz: "Asia/Dubai", defaultDeal: 14000 },
      AU: { currency: "AUD", tz: "Australia/Sydney", defaultDeal: 4200 },
    };

    for (const c of unique) {
      const leadId = crypto.randomUUID();
      const marketMeta = currencyByCountry[c.countryCode] || {
        currency: "USD",
        tz: "UTC",
        defaultDeal: 3000,
      };
      const estValue = meta.estimatedDealValue ?? marketMeta.defaultDeal;
      const consent = meta.consentStatus ?? (c.email || c.phone ? "permitted_b2b" : "unknown");

      this.db
        .prepare(
          `INSERT INTO leads (
            id, organization_id, discovery_run_id, external_place_id, business_name,
            industry, category, country, country_code, state, city, address,
            normalized_domain, website_url, google_maps_url, instagram_url, facebook_url,
            linkedin_url, rating, review_count, business_status, source_provider,
            field_sources, consent_status, pipeline_stage, market_currency, timezone,
            estimated_deal_value, is_demo
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Discovered', ?, ?, ?, 0)`
        )
        .run(
          leadId,
          this.orgId,
          runId,
          c.externalPlaceId,
          c.businessName,
          c.industry,
          c.category,
          c.country,
          c.countryCode,
          c.state,
          c.city,
          c.address,
          c.normalizedDomain || normalizeDomain(c.websiteUrl),
          c.websiteUrl,
          c.googleMapsUrl,
          c.instagramUrl,
          c.facebookUrl,
          c.linkedinUrl,
          c.rating,
          c.reviewCount,
          c.businessStatus,
          c.sourceProvider,
          JSON.stringify(c.fieldSources),
          consent,
          marketMeta.currency,
          marketMeta.tz,
          estValue
        );

      if (c.email || c.phone || meta.contactName) {
        this.db
          .prepare(
            `INSERT INTO lead_contacts (
              id, organization_id, lead_id, contact_name, email, phone, normalized_phone,
              whatsapp_number, source, is_primary, is_verified, dnd_checked, dnd_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 'unchecked')`
          )
          .run(
            crypto.randomUUID(),
            this.orgId,
            leadId,
            meta.contactName || null,
            c.email,
            c.phone,
            c.normalizedPhone || normalizePhone(c.phone),
            c.normalizedPhone || normalizePhone(c.phone),
            c.sourceProvider,
            c.email ? 1 : 0
          );
      }

      this.db
        .prepare(
          `INSERT INTO sales_pipeline (id, organization_id, lead_id, stage, owner_user_id, estimated_value, collected_revenue, currency)
           VALUES (?, ?, ?, 'Discovered', ?, ?, 0, ?)`
        )
        .run(crypto.randomUUID(), this.orgId, leadId, meta.actorUserId || DEFAULT_ADMIN_ID, estValue, marketMeta.currency);

      this.addActivity(
        leadId,
        "lead_discovered",
        `Discovered via ${c.sourceProvider}`,
        `${c.businessName} (${c.city}, ${c.country}) added with strict field provenance.`,
        { provider: c.sourceProvider },
        meta.actorUserId
      );

      // Compute initial baseline score immediately
      const score = computeLeadScore(
        {
          industry: c.industry,
          websiteUrl: c.websiteUrl,
          instagramUrl: c.instagramUrl,
          facebookUrl: c.facebookUrl,
          linkedinUrl: c.linkedinUrl,
          rating: c.rating,
          reviewCount: c.reviewCount,
          hasVerifiedEmail: Boolean(c.email),
          hasPhone: Boolean(c.phone),
          consentStatus: consent,
          hasResponded: false,
          requestedCallback: consent === "callback_requested",
          research: null,
        },
        this.getOrganization().scoringRules
      );
      this.saveLeadScore(leadId, score, "local_heuristic");

      insertedIds.push(leadId);
    }

    if (meta.provider === "google_places") {
      this.incrementIntegrationUsage("google_places", meta.quotaUsed || 1);
    } else if (meta.provider === "openstreetmap") {
      this.incrementIntegrationUsage("openstreetmap", 1);
    }

    this.logAudit(meta.actorUserId ?? null, "discovery.completed", "discovery_run", runId, {
      provider: meta.provider,
      inserted: insertedIds.length,
      deduplicatedSkipped: duplicateCount,
    });

    return { runId, insertedIds, duplicateCount };
  }

  listDiscoveryRuns() {
    return (
      this.db
        .prepare(
          "SELECT * FROM discovery_runs WHERE organization_id = ? ORDER BY datetime(created_at) DESC LIMIT 30"
        )
        .all(this.orgId) as Record<string, unknown>[]
    ).map((r) => ({
      id: String(r.id),
      provider: String(r.provider),
      country: String(r.country),
      state: r.state ? String(r.state) : null,
      city: String(r.city),
      industry: String(r.industry),
      keywords: r.keywords ? String(r.keywords) : null,
      status: String(r.status),
      discoveredCount: Number(r.discovered_count || 0),
      deduplicatedCount: Number(r.deduplicated_count || 0),
      quotaUsed: Number(r.quota_used || 0),
      createdAt: String(r.created_at),
    }));
  }

  updateLeadStage(
    leadId: string,
    stage: PipelineStage,
    actorUserId?: string,
    extra?: { estimatedValue?: number; collectedRevenue?: number; lossReason?: string }
  ) {
    if (!PIPELINE_STAGES.includes(stage)) {
      throw new Error(`Invalid pipeline stage: ${stage}`);
    }
    this.db
      .prepare(
        `UPDATE leads
         SET pipeline_stage = ?,
             estimated_deal_value = COALESCE(?, estimated_deal_value),
             last_activity_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ? AND organization_id = ?`
      )
      .run(stage, extra?.estimatedValue ?? null, leadId, this.orgId);

    this.db
      .prepare(
        `UPDATE sales_pipeline
         SET stage = ?,
             estimated_value = COALESCE(?, estimated_value),
             collected_revenue = COALESCE(?, collected_revenue),
             loss_reason = COALESCE(?, loss_reason),
             updated_at = datetime('now')
         WHERE lead_id = ? AND organization_id = ?`
      )
      .run(
        stage,
        extra?.estimatedValue ?? null,
        extra?.collectedRevenue ?? null,
        extra?.lossReason ?? null,
        leadId,
        this.orgId
      );

    this.addActivity(
      leadId,
      "stage_changed",
      `Pipeline stage → ${stage}`,
      extra?.collectedRevenue ? `Collected revenue recorded: ${extra.collectedRevenue}` : null,
      { stage },
      actorUserId
    );
    this.logAudit(actorUserId ?? null, "lead.stage_updated", "lead", leadId, { stage });
  }

  updateLeadConsent(leadId: string, consentStatus: ConsentStatus, actorUserId?: string) {
    this.db
      .prepare(
        `UPDATE leads
         SET consent_status = ?, consent_recorded_at = datetime('now'),
             last_activity_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND organization_id = ?`
      )
      .run(consentStatus, leadId, this.orgId);

    if (consentStatus === "opted_out" || consentStatus === "dnd_blocked") {
      const contacts = this.db
        .prepare("SELECT email, normalized_phone FROM lead_contacts WHERE lead_id = ?")
        .all(leadId) as Array<{ email: string | null; normalized_phone: string | null }>;
      for (const c of contacts) {
        if (c.email) this.addSuppression("all", c.email, `Consent updated to ${consentStatus}`, leadId, actorUserId);
        if (c.normalized_phone) {
          this.addSuppression("all", c.normalized_phone, `Consent updated to ${consentStatus}`, leadId, actorUserId);
        }
      }
      this.updateLeadStage(leadId, "Opted Out", actorUserId);
    }

    this.addActivity(
      leadId,
      "consent_updated",
      `Consent status → ${consentStatus}`,
      null,
      { consentStatus },
      actorUserId
    );
  }

  // =========================================================================
  // AI Business Research & Scoring
  // =========================================================================

  getAIConfig(overrideProvider?: AIProviderType): AIConfigInput {
    const provider =
      overrideProvider ||
      ((process.env.AGENCYOS_AI_PROVIDER as AIProviderType) || "local_heuristic");
    const geminiCreds = this.getDecryptedProviderConfig("gemini");
    const ollamaCreds = this.getDecryptedProviderConfig("ollama");
    const openaiCreds = this.getDecryptedProviderConfig("openai");

    return {
      provider,
      geminiApiKey: geminiCreds.GEMINI_API_KEY || process.env.GEMINI_API_KEY,
      geminiModel: geminiCreds.GEMINI_MODEL || process.env.GEMINI_MODEL || "gemini-4-hydrogen",
      ollamaBaseUrl: ollamaCreds.OLLAMA_BASE_URL || process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434",
      ollamaModel: ollamaCreds.OLLAMA_MODEL || process.env.OLLAMA_MODEL || "llama3.2",
      openaiApiKey: openaiCreds.OPENAI_API_KEY || process.env.OPENAI_API_KEY,
      openaiModel: openaiCreds.OPENAI_MODEL || process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }

  async runBusinessResearch(
    leadId: string,
    options?: { provider?: AIProviderType; actorUserId?: string }
  ) {
    const detail = this.getLeadDetail(leadId);
    if (!detail) throw new Error("Lead not found");
    const { lead, contacts } = detail;

    const inspection = await inspectOfficialWebsite(lead.websiteUrl);
    const aiConfig = this.getAIConfig(options?.provider);
    const reportResult = await generateBusinessResearchReport(lead, inspection, aiConfig);

    // Enrich discovered verified socials / email from official site without overwriting existing verified fields
    if (
      inspection.extractedSocials.instagramUrl &&
      !lead.instagramUrl
    ) {
      this.db
        .prepare("UPDATE leads SET instagram_url = ? WHERE id = ?")
        .run(inspection.extractedSocials.instagramUrl, leadId);
    }
    if (inspection.extractedSocials.facebookUrl && !lead.facebookUrl) {
      this.db
        .prepare("UPDATE leads SET facebook_url = ? WHERE id = ?")
        .run(inspection.extractedSocials.facebookUrl, leadId);
    }
    if (inspection.extractedSocials.linkedinUrl && !lead.linkedinUrl) {
      this.db
        .prepare("UPDATE leads SET linkedin_url = ? WHERE id = ?")
        .run(inspection.extractedSocials.linkedinUrl, leadId);
    }
    if (inspection.extractedEmails[0] && !contacts.some((c) => c.email)) {
      this.db
        .prepare(
          `INSERT INTO lead_contacts (
            id, organization_id, lead_id, email, source, is_primary, is_verified, dnd_status
          ) VALUES (?, ?, ?, ?, 'official_website', 1, 1, 'clear')`
        )
        .run(crypto.randomUUID(), this.orgId, leadId, inspection.extractedEmails[0]);
    }

    const researchId = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO business_research (
          id, organization_id, lead_id, ai_provider, ai_model, website_reachable,
          http_status, https_enabled, load_time_ms, mobile_viewport, robots_txt_allowed,
          website_quality_summary, social_presence_summary, branding_consistency_summary,
          business_positioning, verified_findings, assumptions, marketing_opportunities,
          automation_opportunities, recommended_services, raw_report
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        researchId,
        this.orgId,
        leadId,
        reportResult.usedProvider,
        reportResult.usedModel,
        inspection.websiteReachable ? 1 : 0,
        inspection.httpStatus,
        inspection.httpsEnabled ? 1 : 0,
        inspection.loadTimeMs,
        inspection.mobileViewport ? 1 : 0,
        inspection.robotsTxtAllowed ? 1 : 0,
        reportResult.data.websiteQualitySummary,
        reportResult.data.socialPresenceSummary,
        reportResult.data.brandingConsistencySummary,
        reportResult.data.businessPositioning,
        JSON.stringify(reportResult.data.verifiedFindings),
        JSON.stringify(reportResult.data.assumptions),
        JSON.stringify(reportResult.data.marketingOpportunities),
        JSON.stringify(reportResult.data.automationOpportunities),
        JSON.stringify(reportResult.data.recommendedServices),
        JSON.stringify({ inspection, fallbackReason: reportResult.fallbackReason || null })
      );

    // Recalculate score with verified research signals
    const refreshedDetail = this.getLeadDetail(leadId)!;
    const score = computeLeadScore(
      {
        industry: refreshedDetail.lead.industry,
        websiteUrl: refreshedDetail.lead.websiteUrl,
        instagramUrl: refreshedDetail.lead.instagramUrl,
        facebookUrl: refreshedDetail.lead.facebookUrl,
        linkedinUrl: refreshedDetail.lead.linkedinUrl,
        rating: refreshedDetail.lead.rating,
        reviewCount: refreshedDetail.lead.reviewCount,
        hasVerifiedEmail: refreshedDetail.contacts.some((c) => Boolean(c.email)),
        hasPhone: refreshedDetail.contacts.some((c) => Boolean(c.phone)),
        consentStatus: refreshedDetail.lead.consentStatus,
        hasResponded: refreshedDetail.conversations.some((c) => c.direction === "inbound"),
        requestedCallback: refreshedDetail.lead.consentStatus === "callback_requested",
        research: {
          websiteReachable: inspection.websiteReachable,
          httpsEnabled: inspection.httpsEnabled,
          mobileViewport: inspection.mobileViewport,
          loadTimeMs: inspection.loadTimeMs,
          marketingOpportunities: reportResult.data.marketingOpportunities,
          automationOpportunities: reportResult.data.automationOpportunities,
          recommendedServices: reportResult.data.recommendedServices,
        },
      },
      this.getOrganization().scoringRules
    );
    this.saveLeadScore(leadId, score, reportResult.usedProvider);

    if (refreshedDetail.lead.pipelineStage === "Discovered") {
      this.updateLeadStage(leadId, "Researched", options?.actorUserId);
    }

    this.incrementIntegrationUsage(reportResult.usedProvider, 1);
    this.addActivity(
      leadId,
      "research_completed",
      `AI Research completed (${reportResult.usedProvider})`,
      `Score updated to ${score.totalScore}/100 (${score.priorityTier}).`,
      { usedProvider: reportResult.usedProvider, fallbackReason: reportResult.fallbackReason },
      options?.actorUserId
    );

    const updatedDetail = this.getLeadDetail(leadId)!;
    return {
      research: updatedDetail.lead.latestResearch!,
      score: updatedDetail.lead.latestScore!,
      usedProvider: reportResult.usedProvider,
      fallbackReason: reportResult.fallbackReason,
    };
  }

  saveLeadScore(
    leadId: string,
    score: ReturnType<typeof computeLeadScore>,
    scoredBy: string
  ) {
    this.db
      .prepare(
        `INSERT INTO lead_scores (
          id, organization_id, lead_id, total_score, business_fit_score, buying_intent_score,
          priority_tier, factor_breakdown, explanation, scored_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        this.orgId,
        leadId,
        score.totalScore,
        score.businessFitScore,
        score.buyingIntentScore,
        score.priorityTier,
        JSON.stringify(score.factorBreakdown),
        score.explanation,
        scoredBy
      );
  }

  rescoreAllLeads(actorUserId?: string): number {
    const weights = this.getOrganization().scoringRules;
    const leads = this.listLeads();
    for (const lead of leads) {
      const detail = this.getLeadDetail(lead.id);
      if (!detail) continue;
      const computed = computeLeadScore(
        {
          industry: lead.industry,
          websiteUrl: lead.websiteUrl,
          instagramUrl: lead.instagramUrl,
          facebookUrl: lead.facebookUrl,
          linkedinUrl: lead.linkedinUrl,
          rating: lead.rating,
          reviewCount: lead.reviewCount,
          hasVerifiedEmail: detail.contacts.some((c) => Boolean(c.email)),
          hasPhone: detail.contacts.some((c) => Boolean(c.phone)),
          consentStatus: lead.consentStatus,
          hasResponded: detail.conversations.some((c) => c.direction === "inbound"),
          requestedCallback: lead.consentStatus === "callback_requested",
          research: lead.latestResearch ?? null,
        },
        weights
      );
      this.saveLeadScore(lead.id, computed, "rules_engine");
    }
    this.logAudit(actorUserId ?? null, "scoring.recalculated", "organization", this.orgId, {
      count: leads.length,
    });
    return leads.length;
  }

  // =========================================================================
  // Outreach, Suppression & Conversations
  // =========================================================================

  isSuppressed(identifier: string | null | undefined, channel: "email" | "whatsapp" | "phone"): boolean {
    if (!identifier) return false;
    const clean = identifier.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT id FROM suppression_list
         WHERE organization_id = ? AND lower(identifier) = ? AND (channel = 'all' OR channel = ?)
         LIMIT 1`
      )
      .get(this.orgId, clean, channel);
    return Boolean(row);
  }

  addSuppression(
    channel: "all" | "email" | "whatsapp" | "phone",
    identifier: string,
    reason: string,
    leadId?: string,
    actorUserId?: string
  ) {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO suppression_list (id, organization_id, lead_id, channel, identifier, reason, added_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        this.orgId,
        leadId ?? null,
        channel,
        identifier.trim().toLowerCase(),
        reason,
        actorUserId ?? null
      );
  }

  listSuppressionList() {
    return (
      this.db
        .prepare(
          "SELECT * FROM suppression_list WHERE organization_id = ? ORDER BY datetime(created_at) DESC"
        )
        .all(this.orgId) as Record<string, unknown>[]
    ).map((r) => ({
      id: String(r.id),
      lead_id: r.lead_id ? String(r.lead_id) : null,
      channel: String(r.channel),
      identifier: String(r.identifier),
      reason: String(r.reason),
      created_at: String(r.created_at),
    }));
  }

  listCampaigns(): OutreachCampaignRecord[] {
    return (
      this.db
        .prepare("SELECT * FROM outreach_campaigns WHERE organization_id = ? ORDER BY datetime(created_at) DESC")
        .all(this.orgId) as Record<string, unknown>[]
    ).map((c) => ({
      id: String(c.id),
      name: String(c.name),
      targetIndustry: c.target_industry ? String(c.target_industry) : null,
      targetMarket: String(c.target_market || "ALL"),
      channel: c.channel as OutreachCampaignRecord["channel"],
      status: c.status as OutreachCampaignRecord["status"],
      requiresManualApproval: Boolean(c.requires_manual_approval),
      approvedAt: c.approved_at ? String(c.approved_at) : null,
      sequenceSteps: parseJson(c.sequence_steps, []),
      createdAt: String(c.created_at),
    }));
  }

  listOutreachMessages(filters?: { leadId?: string; campaignId?: string }): OutreachMessageRecord[] {
    let sql = `SELECT m.*, l.business_name, lc.email as recipient_email, lc.phone as recipient_phone
               FROM outreach_messages m
               JOIN leads l ON l.id = m.lead_id
               LEFT JOIN lead_contacts lc ON lc.lead_id = l.id AND lc.is_primary = 1
               WHERE m.organization_id = ?`;
    const params: (string | number)[] = [this.orgId];
    if (filters?.leadId) {
      sql += " AND m.lead_id = ?";
      params.push(filters.leadId);
    }
    if (filters?.campaignId) {
      sql += " AND m.campaign_id = ?";
      params.push(filters.campaignId);
    }
    sql += " ORDER BY datetime(m.created_at) DESC";

    return (this.db.prepare(sql).all(...params) as Record<string, unknown>[]).map((m) => ({
      id: String(m.id),
      campaignId: m.campaign_id ? String(m.campaign_id) : null,
      leadId: String(m.lead_id),
      businessName: String(m.business_name),
      recipientEmail: m.recipient_email ? String(m.recipient_email) : null,
      recipientPhone: m.recipient_phone ? String(m.recipient_phone) : null,
      stepNumber: Number(m.step_number),
      channel: m.channel as OutreachMessageRecord["channel"],
      subject: m.subject ? String(m.subject) : null,
      body: String(m.body),
      personalizationEvidence: parseJson(m.personalization_evidence, []),
      approvalStatus: m.approval_status as OutreachMessageRecord["approvalStatus"],
      deliveryStatus: m.delivery_status as OutreachMessageRecord["deliveryStatus"],
      providerMessageId: m.provider_message_id ? String(m.provider_message_id) : null,
      errorMessage: m.error_message ? String(m.error_message) : null,
      scheduledFor: m.scheduled_for ? String(m.scheduled_for) : null,
      sentAt: m.sent_at ? String(m.sent_at) : null,
      repliedAt: m.replied_at ? String(m.replied_at) : null,
      createdAt: String(m.created_at),
    }));
  }

  createCampaign(input: {
    name: string;
    targetIndustry?: string;
    targetMarket?: string;
    channel: "email" | "whatsapp" | "phone_callback" | "contact_form";
    sequenceSteps: Array<{ day: number; label: string; templateHint: string }>;
    actorUserId?: string;
  }) {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO outreach_campaigns (
          id, organization_id, name, target_industry, target_market, channel, status,
          requires_manual_approval, sequence_steps
        ) VALUES (?, ?, ?, ?, ?, ?, 'awaiting_approval', 1, ?)`
      )
      .run(
        id,
        this.orgId,
        input.name,
        input.targetIndustry || null,
        input.targetMarket || "ALL",
        input.channel,
        JSON.stringify(input.sequenceSteps)
      );
    this.logAudit(input.actorUserId ?? null, "campaign.created", "outreach_campaign", id, {
      name: input.name,
      channel: input.channel,
    });
    return this.listCampaigns().find((c) => c.id === id)!;
  }

  approveCampaign(campaignId: string, actorUserId?: string) {
    this.db
      .prepare(
        `UPDATE outreach_campaigns
         SET status = 'active', approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND organization_id = ?`
      )
      .run(actorUserId ?? DEFAULT_ADMIN_ID, campaignId, this.orgId);
    this.logAudit(actorUserId ?? null, "campaign.approved", "outreach_campaign", campaignId, {});
  }

  createOutreachDraft(input: {
    campaignId?: string | null;
    leadId: string;
    stepNumber?: number;
    channel: "email" | "whatsapp" | "phone_callback" | "contact_form";
    subject: string | null;
    body: string;
    personalizationEvidence: string[];
    actorUserId?: string;
  }): { ok: true; id: string } | { ok: false; error: string } {
    const detail = this.getLeadDetail(input.leadId);
    if (!detail) return { ok: false, error: "Lead not found." };
    const { lead, contacts } = detail;

    if (lead.consentStatus === "opted_out" || lead.consentStatus === "dnd_blocked") {
      return { ok: false, error: `Lead is marked ${lead.consentStatus} and cannot be messaged.` };
    }

    const email = contacts.find((c) => c.email)?.email;
    const phone = contacts.find((c) => c.normalizedPhone)?.normalizedPhone;
    const suppressionChannel = input.channel === "whatsapp" ? "whatsapp" : input.channel === "phone_callback" ? "phone" : "email";
    if (this.isSuppressed(email, suppressionChannel) || this.isSuppressed(phone, suppressionChannel)) {
      return { ok: false, error: "Recipient is on the suppression list." };
    }

    if (input.channel === "whatsapp" && lead.consentStatus !== "opted_in" && lead.consentStatus !== "callback_requested") {
      return {
        ok: false,
        error:
          "WhatsApp outreach requires explicit opt-in or callback permission (anti-spam compliance).",
      };
    }

    const id = crypto.randomUUID();
    try {
      this.db
        .prepare(
          `INSERT INTO outreach_messages (
            id, organization_id, campaign_id, lead_id, step_number, channel,
            subject, body, personalization_evidence, approval_status, delivery_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', 'draft')`
        )
        .run(
          id,
          this.orgId,
          input.campaignId ?? null,
          input.leadId,
          input.stepNumber ?? 1,
          input.channel,
          input.subject,
          input.body,
          JSON.stringify(input.personalizationEvidence)
        );
    } catch {
      return {
        ok: false,
        error: "Duplicate outreach prevented: this lead already has a message for this campaign step.",
      };
    }

    this.addActivity(
      input.leadId,
      "outreach_drafted",
      `Outreach drafted (${input.channel})`,
      input.subject || input.body.slice(0, 120),
      { messageId: id },
      input.actorUserId
    );
    return { ok: true, id };
  }

  markMessageStatus(
    messageId: string,
    updates: {
      approvalStatus?: OutreachMessageRecord["approvalStatus"];
      deliveryStatus?: OutreachMessageRecord["deliveryStatus"];
      providerMessageId?: string | null;
      errorMessage?: string | null;
    }
  ) {
    this.db
      .prepare(
        `UPDATE outreach_messages
         SET approval_status = COALESCE(?, approval_status),
             delivery_status = COALESCE(?, delivery_status),
             provider_message_id = COALESCE(?, provider_message_id),
             error_message = ?,
             sent_at = CASE WHEN ? IN ('sent','delivered') AND sent_at IS NULL THEN datetime('now') ELSE sent_at END,
             replied_at = CASE WHEN ? IN ('replied','positive_reply','negative_reply','opted_out') AND replied_at IS NULL THEN datetime('now') ELSE replied_at END
         WHERE id = ? AND organization_id = ?`
      )
      .run(
        updates.approvalStatus ?? null,
        updates.deliveryStatus ?? null,
        updates.providerMessageId ?? null,
        updates.errorMessage ?? null,
        updates.deliveryStatus ?? "",
        updates.deliveryStatus ?? "",
        messageId,
        this.orgId
      );
  }

  listConversations(filters?: { leadId?: string }): ConversationMessage[] {
    let sql = `SELECT c.*, l.business_name
               FROM conversations c
               JOIN leads l ON l.id = c.lead_id
               WHERE c.organization_id = ?`;
    const params: string[] = [this.orgId];
    if (filters?.leadId) {
      sql += " AND c.lead_id = ?";
      params.push(filters.leadId);
    }
    sql += " ORDER BY datetime(c.created_at) DESC";
    return (this.db.prepare(sql).all(...params) as Record<string, unknown>[]).map((c) => ({
      id: String(c.id),
      leadId: String(c.lead_id),
      businessName: String(c.business_name),
      channel: c.channel as ConversationMessage["channel"],
      direction: c.direction as ConversationMessage["direction"],
      senderLabel: String(c.sender_label),
      subject: c.subject ? String(c.subject) : null,
      messageText: String(c.message_text),
      sentiment: c.sentiment as ConversationMessage["sentiment"],
      requiresAction: Boolean(c.requires_action),
      createdAt: String(c.created_at),
    }));
  }

  addConversationMessage(input: {
    leadId: string;
    channel: ConversationMessage["channel"];
    direction: ConversationMessage["direction"];
    senderLabel: string;
    subject?: string | null;
    messageText: string;
    sentiment: ConversationMessage["sentiment"];
    actorUserId?: string;
  }) {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO conversations (
          id, organization_id, lead_id, channel, direction, sender_label, subject,
          message_text, sentiment, requires_action
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        this.orgId,
        input.leadId,
        input.channel,
        input.direction,
        input.senderLabel,
        input.subject ?? null,
        input.messageText,
        input.sentiment,
        input.direction === "inbound" &&
          (input.sentiment === "positive" || input.sentiment === "callback_requested")
          ? 1
          : 0
      );

    if (input.sentiment === "opt_out") {
      this.updateLeadConsent(input.leadId, "opted_out", input.actorUserId);
    } else if (input.sentiment === "callback_requested") {
      this.updateLeadConsent(input.leadId, "callback_requested", input.actorUserId);
      this.updateLeadStage(input.leadId, "Interested", input.actorUserId);
    } else if (input.direction === "inbound" && input.sentiment === "positive") {
      this.updateLeadConsent(input.leadId, "opted_in", input.actorUserId);
      this.updateLeadStage(input.leadId, "Responded", input.actorUserId);
    }

    this.addActivity(
      input.leadId,
      `conversation_${input.direction}`,
      `${input.direction === "inbound" ? "Reply received" : "Message logged"} (${input.channel})`,
      input.messageText.slice(0, 140),
      { sentiment: input.sentiment },
      input.actorUserId
    );
    return id;
  }

  // =========================================================================
  // Qualification & Compliant Call Transcripts
  // =========================================================================

  listQualifications(filters?: { leadId?: string }): CallQualificationRecord[] {
    let sql = `SELECT q.*, l.business_name,
                      cs.provider as call_provider, cs.status as call_status, cs.consent_verified,
                      ct.raw_text, ct.transcript_turns, ct.retention_days, ct.deleted_at
               FROM qualifications q
               JOIN leads l ON l.id = q.lead_id
               LEFT JOIN call_sessions cs ON cs.id = q.call_session_id
               LEFT JOIN call_transcripts ct ON ct.call_session_id = q.call_session_id
               WHERE q.organization_id = ?`;
    const params: string[] = [this.orgId];
    if (filters?.leadId) {
      sql += " AND q.lead_id = ?";
      params.push(filters.leadId);
    }
    sql += " ORDER BY datetime(q.created_at) DESC";

    return (this.db.prepare(sql).all(...params) as Record<string, unknown>[]).map((q) => ({
      id: String(q.id),
      leadId: String(q.lead_id),
      businessName: String(q.business_name),
      callSessionId: q.call_session_id ? String(q.call_session_id) : null,
      provider: String(q.call_provider || "ai_simulator"),
      callStatus: String(q.call_status || "completed"),
      consentVerified: Boolean(q.consent_verified ?? 1),
      businessType: q.business_type ? String(q.business_type) : null,
      requestedService: q.requested_service ? String(q.requested_service) : null,
      hasExistingWebsite:
        q.has_existing_website === null || q.has_existing_website === undefined
          ? null
          : Boolean(q.has_existing_website),
      mainRequirement: q.main_requirement ? String(q.main_requirement) : null,
      budgetRange: q.budget_range ? String(q.budget_range) : null,
      budgetCurrency: String(q.budget_currency || "INR"),
      timeline: q.timeline ? String(q.timeline) : null,
      decisionMakerStatus: (q.decision_maker_status as CallQualificationRecord["decisionMakerStatus"]) || "unknown",
      interestLevel: (q.interest_level as CallQualificationRecord["interestLevel"]) || "medium",
      objections: parseJson(q.objections, []),
      preferredMeetingTime: q.preferred_meeting_time ? String(q.preferred_meeting_time) : null,
      nextAction: q.next_action ? String(q.next_action) : null,
      summary: String(q.summary),
      aiProvider: String(q.ai_provider || "local_heuristic"),
      transcriptText: q.deleted_at ? "[Deleted by retention/privacy control]" : q.raw_text ? String(q.raw_text) : null,
      transcriptTurns: q.deleted_at ? [] : parseJson(q.transcript_turns, []),
      retentionDays: q.retention_days ? Number(q.retention_days) : 90,
      transcriptDeleted: Boolean(q.deleted_at),
      createdAt: String(q.created_at),
    }));
  }

  saveQualificationResult(input: {
    leadId: string;
    provider: "exotel" | "twilio" | "human_sdr" | "ai_simulator";
    consentVerified: boolean;
    externalCallSid?: string | null;
    callStatus: string;
    transcriptTurns: Array<{ role: "assistant" | "prospect"; text: string; timestamp: string }>;
    rawText: string;
    retentionDays?: number;
    extracted: {
      businessType: string;
      requestedService: string;
      hasExistingWebsite: boolean | null;
      mainRequirement: string;
      budgetRange: string;
      budgetCurrency: string;
      timeline: string;
      decisionMakerStatus: "yes" | "influencer" | "no" | "unknown";
      interestLevel: "high" | "medium" | "low" | "declined" | "human_requested";
      objections: string[];
      preferredMeetingTime: string;
      nextAction: string;
      summary: string;
    };
    aiProvider: string;
    actorUserId?: string;
  }) {
    const callSessionId = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO call_sessions (
          id, organization_id, lead_id, provider, consent_verified, disclosure_played,
          status, external_call_sid, duration_seconds, started_at, ended_at
        ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, datetime('now','-3 minutes'), datetime('now'))`
      )
      .run(
        callSessionId,
        this.orgId,
        input.leadId,
        input.provider,
        input.consentVerified ? 1 : 0,
        input.callStatus,
        input.externalCallSid ?? null,
        Math.max(30, input.transcriptTurns.length * 25)
      );

    const retention = input.retentionDays ?? 90;
    this.db
      .prepare(
        `INSERT INTO call_transcripts (
          id, organization_id, call_session_id, lead_id, consent_to_record,
          transcript_turns, raw_text, retention_days, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`
      )
      .run(
        crypto.randomUUID(),
        this.orgId,
        callSessionId,
        input.leadId,
        input.consentVerified ? 1 : 0,
        JSON.stringify(input.transcriptTurns),
        input.rawText,
        retention,
        `+${retention} days`
      );

    const qualId = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO qualifications (
          id, organization_id, lead_id, call_session_id, business_type, requested_service,
          has_existing_website, main_requirement, budget_range, budget_currency, timeline,
          decision_maker_status, interest_level, objections, preferred_meeting_time,
          next_action, summary, ai_provider
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        qualId,
        this.orgId,
        input.leadId,
        callSessionId,
        input.extracted.businessType,
        input.extracted.requestedService,
        input.extracted.hasExistingWebsite === null ? null : input.extracted.hasExistingWebsite ? 1 : 0,
        input.extracted.mainRequirement,
        input.extracted.budgetRange,
        input.extracted.budgetCurrency,
        input.extracted.timeline,
        input.extracted.decisionMakerStatus,
        input.extracted.interestLevel,
        JSON.stringify(input.extracted.objections),
        input.extracted.preferredMeetingTime,
        input.extracted.nextAction,
        input.extracted.summary,
        input.aiProvider
      );

    if (input.extracted.interestLevel === "high") {
      this.updateLeadStage(input.leadId, "Qualified", input.actorUserId);
    } else if (input.extracted.interestLevel === "declined") {
      this.updateLeadStage(input.leadId, "Not Interested", input.actorUserId);
    } else {
      this.updateLeadStage(input.leadId, "Qualification Pending", input.actorUserId);
    }

    this.addActivity(
      input.leadId,
      "qualification_completed",
      `AI Qualification (${input.extracted.interestLevel})`,
      input.extracted.summary,
      { qualificationId: qualId },
      input.actorUserId
    );
    return { qualificationId: qualId, callSessionId };
  }

  deleteCallTranscript(callSessionId: string, actorUserId?: string) {
    this.db
      .prepare(
        `UPDATE call_transcripts
         SET raw_text = '[Deleted]', transcript_turns = '[]', deleted_at = datetime('now')
         WHERE call_session_id = ? AND organization_id = ?`
      )
      .run(callSessionId, this.orgId);
    this.logAudit(actorUserId ?? null, "transcript.deleted", "call_session", callSessionId, {});
  }

  // =========================================================================
  // Calendar Settings & Appointments
  // =========================================================================

  getCalendarSettings(): CalendarSettings & {
    accessToken: string | null;
    refreshToken: string | null;
  } {
    const row = this.db
      .prepare("SELECT * FROM calendar_integrations WHERE organization_id = ? LIMIT 1")
      .get(this.orgId) as Record<string, unknown>;
    const access = decryptJson(row.access_token_encrypted as string | null);
    const refresh = decryptJson(row.refresh_token_encrypted as string | null);

    return {
      id: String(row.id),
      provider: (row.provider as CalendarSettings["provider"]) || "local_ics",
      accountEmail: row.account_email ? String(row.account_email) : null,
      calendarId: String(row.calendar_id || "primary"),
      workingDays: parseJson<number[]>(row.working_days, [1, 2, 3, 4, 5, 6]),
      workingHoursStart: String(row.working_hours_start || "10:00"),
      workingHoursEnd: String(row.working_hours_end || "18:00"),
      meetingDurationMinutes: Number(row.meeting_duration_minutes || 30),
      bufferMinutes: Number(row.buffer_minutes || 15),
      breakWindows: parseJson<Array<{ start: string; end: string }>>(row.break_windows, []),
      minNoticeHours: Number(row.min_notice_hours || 4),
      maxBookingsPerDay: Number(row.max_bookings_per_day || 6),
      timezone: String(row.timezone || "Asia/Kolkata"),
      status: (row.status as CalendarSettings["status"]) || "connected",
      lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
      accessToken: access.token || null,
      refreshToken: refresh.token || null,
    };
  }

  updateCalendarSettings(
    updates: Partial<CalendarSettings> & {
      accessToken?: string;
      refreshToken?: string;
    },
    actorUserId?: string
  ) {
    const cur = this.getCalendarSettings();
    const encAccess = updates.accessToken
      ? encryptJson({ token: updates.accessToken })
      : null;
    const encRefresh = updates.refreshToken
      ? encryptJson({ token: updates.refreshToken })
      : null;

    this.db
      .prepare(
        `UPDATE calendar_integrations
         SET provider = ?, account_email = ?, calendar_id = ?,
             working_days = ?, working_hours_start = ?, working_hours_end = ?,
             meeting_duration_minutes = ?, buffer_minutes = ?, break_windows = ?,
             min_notice_hours = ?, max_bookings_per_day = ?, timezone = ?,
             status = COALESCE(?, status),
             access_token_encrypted = COALESCE(?, access_token_encrypted),
             refresh_token_encrypted = COALESCE(?, refresh_token_encrypted),
             last_synced_at = CASE WHEN ? IS NOT NULL THEN datetime('now') ELSE last_synced_at END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        updates.provider ?? cur.provider,
        updates.accountEmail ?? cur.accountEmail,
        updates.calendarId ?? cur.calendarId,
        JSON.stringify(updates.workingDays ?? cur.workingDays),
        updates.workingHoursStart ?? cur.workingHoursStart,
        updates.workingHoursEnd ?? cur.workingHoursEnd,
        updates.meetingDurationMinutes ?? cur.meetingDurationMinutes,
        updates.bufferMinutes ?? cur.bufferMinutes,
        JSON.stringify(updates.breakWindows ?? cur.breakWindows),
        updates.minNoticeHours ?? cur.minNoticeHours,
        updates.maxBookingsPerDay ?? cur.maxBookingsPerDay,
        updates.timezone ?? cur.timezone,
        updates.status ?? null,
        encAccess,
        encRefresh,
        encAccess,
        cur.id
      );

    this.logAudit(actorUserId ?? null, "calendar.settings_updated", "calendar_integration", cur.id, {});
    return this.getCalendarSettings();
  }

  listAppointments(filters?: { leadId?: string }): AppointmentRecord[] {
    let sql = `SELECT a.*, l.business_name
               FROM appointments a
               JOIN leads l ON l.id = a.lead_id
               WHERE a.organization_id = ?`;
    const params: string[] = [this.orgId];
    if (filters?.leadId) {
      sql += " AND a.lead_id = ?";
      params.push(filters.leadId);
    }
    sql += " ORDER BY datetime(a.start_time) ASC";
    return (this.db.prepare(sql).all(...params) as Record<string, unknown>[]).map((a) => ({
      id: String(a.id),
      leadId: String(a.lead_id),
      businessName: String(a.business_name),
      qualificationId: a.qualification_id ? String(a.qualification_id) : null,
      prospectName: String(a.prospect_name),
      prospectEmail: a.prospect_email ? String(a.prospect_email) : null,
      prospectPhone: a.prospect_phone ? String(a.prospect_phone) : null,
      meetingType: String(a.meeting_type),
      startTime: String(a.start_time),
      endTime: String(a.end_time),
      prospectTimezone: String(a.prospect_timezone),
      status: a.status as AppointmentStatus,
      prospectAgreed: Boolean(a.prospect_agreed),
      googleEventId: a.google_event_id ? String(a.google_event_id) : null,
      meetingLink: a.meeting_link ? String(a.meeting_link) : null,
      notes: a.notes ? String(a.notes) : null,
      reminderSent: Boolean(a.reminder_sent),
      createdAt: String(a.created_at),
    }));
  }

  bookAppointment(input: {
    leadId: string;
    qualificationId?: string | null;
    prospectName: string;
    prospectEmail?: string | null;
    prospectPhone?: string | null;
    meetingType: string;
    startTime: string;
    endTime: string;
    prospectTimezone: string;
    prospectAgreed: boolean;
    status?: AppointmentStatus;
    googleEventId?: string | null;
    meetingLink?: string | null;
    notes?: string | null;
    actorUserId?: string;
  }): { ok: true; appointment: AppointmentRecord } | { ok: false; error: string } {
    if (!input.prospectAgreed) {
      return {
        ok: false,
        error: "Compliance rule: never create a calendar event without explicit prospect agreement.",
      };
    }

    const startMs = new Date(input.startTime).getTime();
    const endMs = new Date(input.endTime).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return { ok: false, error: "Invalid appointment time range." };
    }

    const existing = this.listAppointments().filter(
      (a) => a.status === "confirmed" || a.status === "awaiting_confirmation"
    );
    const bufferMs = Math.max(0, this.getCalendarSettings().bufferMinutes) * 60_000;
    const conflict = existing.find((a) => {
      const aStart = new Date(a.startTime).getTime() - bufferMs;
      const aEnd = new Date(a.endTime).getTime() + bufferMs;
      return startMs < aEnd && endMs > aStart;
    });
    if (conflict) {
      return {
        ok: false,
        error: `Slot conflicts with existing appointment (${conflict.businessName || conflict.prospectName}) including buffer window.`,
      };
    }

    const id = crypto.randomUUID();
    const status = input.status ?? "confirmed";
    this.db
      .prepare(
        `INSERT INTO appointments (
          id, organization_id, lead_id, qualification_id, prospect_name, prospect_email,
          prospect_phone, meeting_type, start_time, end_time, prospect_timezone, status,
          prospect_agreed, google_event_id, meeting_link, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
      .run(
        id,
        this.orgId,
        input.leadId,
        input.qualificationId ?? null,
        input.prospectName,
        input.prospectEmail ?? null,
        input.prospectPhone ?? null,
        input.meetingType,
        new Date(startMs).toISOString(),
        new Date(endMs).toISOString(),
        input.prospectTimezone,
        status,
        input.googleEventId ?? null,
        input.meetingLink ?? null,
        input.notes ?? null
      );

    this.updateLeadStage(input.leadId, "Meeting Scheduled", input.actorUserId);
    this.addActivity(
      input.leadId,
      "appointment_scheduled",
      `Consultation ${status} for ${new Date(startMs).toLocaleString()}`,
      input.notes ?? null,
      { appointmentId: id },
      input.actorUserId
    );
    this.logAudit(input.actorUserId ?? null, "appointment.created", "appointment", id, {
      leadId: input.leadId,
      status,
    });

    const created = this.listAppointments().find((a) => a.id === id)!;
    return { ok: true, appointment: created };
  }

  updateAppointmentStatus(
    appointmentId: string,
    status: AppointmentStatus,
    actorUserId?: string,
    reschedule?: { startTime: string; endTime: string }
  ) {
    const current = this.listAppointments().find((a) => a.id === appointmentId);
    if (!current) throw new Error("Appointment not found");

    this.db
      .prepare(
        `UPDATE appointments
         SET status = ?,
             start_time = COALESCE(?, start_time),
             end_time = COALESCE(?, end_time),
             updated_at = datetime('now')
         WHERE id = ? AND organization_id = ?`
      )
      .run(
        status,
        reschedule?.startTime ?? null,
        reschedule?.endTime ?? null,
        appointmentId,
        this.orgId
      );

    if (status === "completed") {
      this.updateLeadStage(current.leadId, "Meeting Completed", actorUserId);
    }
    this.addActivity(
      current.leadId,
      "appointment_updated",
      `Appointment status → ${status}`,
      reschedule ? `Rescheduled to ${reschedule.startTime}` : null,
      { appointmentId, status },
      actorUserId
    );
  }

  // =========================================================================
  // Proposals & Analytics
  // =========================================================================

  listProposals(filters?: { leadId?: string }): ProposalRecord[] {
    let sql = `SELECT p.*, l.business_name
               FROM proposals p
               JOIN leads l ON l.id = p.lead_id
               WHERE p.organization_id = ?`;
    const params: string[] = [this.orgId];
    if (filters?.leadId) {
      sql += " AND p.lead_id = ?";
      params.push(filters.leadId);
    }
    sql += " ORDER BY datetime(p.created_at) DESC";
    return (this.db.prepare(sql).all(...params) as Record<string, unknown>[]).map((p) => ({
      id: String(p.id),
      leadId: String(p.lead_id),
      businessName: String(p.business_name),
      title: String(p.title),
      services: parseJson<string[]>(p.services, []),
      amount: Number(p.amount),
      currency: String(p.currency),
      status: p.status as ProposalRecord["status"],
      validUntil: p.valid_until ? String(p.valid_until) : null,
      notes: p.notes ? String(p.notes) : null,
      createdAt: String(p.created_at),
    }));
  }

  createProposal(input: {
    leadId: string;
    title: string;
    services: string[];
    amount: number;
    currency: string;
    validUntil?: string | null;
    notes?: string | null;
    actorUserId?: string;
  }) {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO proposals (id, organization_id, lead_id, title, services, amount, currency, status, valid_until, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?)`
      )
      .run(
        id,
        this.orgId,
        input.leadId,
        input.title,
        JSON.stringify(input.services),
        input.amount,
        input.currency,
        input.validUntil ?? null,
        input.notes ?? null
      );
    this.updateLeadStage(input.leadId, "Proposal Sent", input.actorUserId, {
      estimatedValue: input.amount,
    });
    return this.listProposals().find((p) => p.id === id)!;
  }

  updateProposalStatus(
    proposalId: string,
    status: ProposalRecord["status"],
    actorUserId?: string
  ) {
    const prop = this.listProposals().find((p) => p.id === proposalId);
    if (!prop) throw new Error("Proposal not found");
    this.db
      .prepare("UPDATE proposals SET status = ?, updated_at = datetime('now') WHERE id = ?")
      .run(status, proposalId);
    if (status === "accepted") {
      this.updateLeadStage(prop.leadId, "Won", actorUserId, {
        collectedRevenue: prop.amount,
      });
    } else if (status === "declined") {
      this.updateLeadStage(prop.leadId, "Lost", actorUserId, {
        lossReason: "Proposal declined",
      });
    }
  }

  getAnalyticsSummary(rangeDays: number | "today" | "all" = "30" as unknown as number) {
    const org = this.getOrganization();
    const leads = this.listLeads();
    const outreach = this.listOutreachMessages();
    const appointments = this.listAppointments();
    const proposals = this.listProposals();

    const now = Date.now();
    const cutoffMs =
      rangeDays === "today"
        ? new Date().setHours(0, 0, 0, 0)
        : rangeDays === "all"
          ? 0
          : now - Number(rangeDays || 30) * 86_400_000;

    const inRange = (iso: string) => new Date(iso).getTime() >= cutoffMs;

    const rLeads = leads.filter((l) => inRange(l.createdAt));
    const rOutreach = outreach.filter((m) => inRange(m.createdAt));
    const rAppts = appointments.filter((a) => inRange(a.createdAt));
    const rProps = proposals.filter((p) => inRange(p.createdAt));

    const sentStatuses = new Set(["sent", "delivered", "replied", "positive_reply", "negative_reply", "opted_out"]);
    const sentMessages = rOutreach.filter((m) => sentStatuses.has(m.deliveryStatus));
    const positiveReplies = rOutreach.filter((m) => m.deliveryStatus === "positive_reply").length;
    const negativeReplies = rOutreach.filter((m) => m.deliveryStatus === "negative_reply").length;
    const optedOutCount = rOutreach.filter((m) => m.deliveryStatus === "opted_out").length;

    const confirmedOrDone = rAppts.filter(
      (a) => a.status === "confirmed" || a.status === "completed"
    );
    const completedMeetings = rAppts.filter((a) => a.status === "completed");
    const noShows = rAppts.filter((a) => a.status === "no_show");

    const wonLeads = rLeads.filter((l) => l.pipelineStage === "Won");

    // Strictly separate Estimated Pipeline Value vs Actual Collected Revenue (USD normalized & INR)
    const estimatedPipelineUsd = rLeads
      .filter((l) => !["Won", "Lost", "Not Interested", "Opted Out"].includes(l.pipelineStage))
      .reduce((acc, l) => acc + toUsdEquivalent(l.estimatedDealValue, l.marketCurrency), 0);

    const actualCollectedUsd = wonLeads.reduce(
      (acc, l) => acc + toUsdEquivalent(l.collectedRevenue || l.estimatedDealValue, l.marketCurrency),
      0
    );

    const qualifiedCount = rLeads.filter((l) =>
      ["Qualified", "Meeting Scheduled", "Meeting Completed", "Proposal Sent", "Negotiation", "Won"].includes(
        l.pipelineStage
      )
    ).length;

    const funnel = [
      { stage: "Discovered", count: rLeads.length },
      { stage: "Researched", count: rLeads.filter((l) => Boolean(l.latestResearch)).length },
      { stage: "Outreach Sent", count: sentMessages.length },
      { stage: "Responded", count: positiveReplies + negativeReplies },
      { stage: "Qualified", count: qualifiedCount },
      { stage: "Scheduled", count: confirmedOrDone.length },
      { stage: "Completed", count: completedMeetings.length },
      { stage: "Won", count: wonLeads.length },
    ];

    const byIndustryMap = new Map<string, { industry: string; leads: number; qualified: number; won: number }>();
    for (const l of rLeads) {
      const entry = byIndustryMap.get(l.industry) || {
        industry: l.industry,
        leads: 0,
        qualified: 0,
        won: 0,
      };
      entry.leads += 1;
      if (["Qualified", "Meeting Scheduled", "Meeting Completed", "Proposal Sent", "Negotiation", "Won"].includes(l.pipelineStage)) {
        entry.qualified += 1;
      }
      if (l.pipelineStage === "Won") entry.won += 1;
      byIndustryMap.set(l.industry, entry);
    }

    const byChannelMap = new Map<string, { channel: string; sent: number; positive: number }>();
    for (const m of rOutreach) {
      const entry = byChannelMap.get(m.channel) || { channel: m.channel, sent: 0, positive: 0 };
      if (sentStatuses.has(m.deliveryStatus)) entry.sent += 1;
      if (m.deliveryStatus === "positive_reply") entry.positive += 1;
      byChannelMap.set(m.channel, entry);
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const todayAppts = appointments.filter((a) => a.startTime.slice(0, 10) === todayKey);

    return {
      dailyTargets: org.dailyTargets,
      todayProgress: {
        qualifiedProspects: leads.filter(
          (l) => l.pipelineStage === "Qualified" && l.updatedAt.slice(0, 10) === todayKey
        ).length,
        confirmedConsultations: todayAppts.filter((a) => a.status === "confirmed").length,
        completedMeetings: todayAppts.filter((a) => a.status === "completed").length,
      },
      totals: {
        totalDiscovered: rLeads.length,
        researchCompleted: rLeads.filter((l) => Boolean(l.latestResearch)).length,
        leadsQualified: qualifiedCount,
        outreachDrafted: rOutreach.length,
        outreachSent: sentMessages.length,
        positiveReplies,
        negativeReplies,
        optedOutCount,
        positiveResponseRate: sentMessages.length
          ? Math.round((positiveReplies / sentMessages.length) * 100)
          : 0,
        negativeResponseRate: sentMessages.length
          ? Math.round((negativeReplies / sentMessages.length) * 100)
          : 0,
        appointmentBookingRate: qualifiedCount
          ? Math.round((confirmedOrDone.length / qualifiedCount) * 100)
          : 0,
        appointmentsScheduled: confirmedOrDone.length,
        meetingsCompleted: completedMeetings.length,
        noShowRate: confirmedOrDone.length
          ? Math.round((noShows.length / confirmedOrDone.length) * 100)
          : 0,
        proposalsSent: rProps.length,
        dealsWon: wonLeads.length,
        estimatedPipelineUsd,
        actualCollectedUsd,
        averageDealUsd: wonLeads.length
          ? Math.round(actualCollectedUsd / wonLeads.length)
          : 0,
      },
      funnel,
      byIndustry: Array.from(byIndustryMap.values()),
      byChannel: Array.from(byChannelMap.values()),
    };
  }

  // =========================================================================
  // Integrations, Workflows, Jobs & Audit Logs
  // =========================================================================

  listIntegrations(): IntegrationStatusRecord[] {
    const metaByProvider: Record<
      string,
      { category: IntegrationStatusRecord["category"]; isFreeOption: boolean; docsNote: string }
    > = {
      local_heuristic: { category: "ai", isFreeOption: true, docsNote: "Zero-cost deterministic scoring & research synthesizer" },
      ollama: { category: "ai", isFreeOption: true, docsNote: "100% free local LLM via Ollama (http://127.0.0.1:11434)" },
      gemini: { category: "ai", isFreeOption: true, docsNote: "Google Gemini API (@google/genai SDK — free tier & paid)" },
      openai: { category: "ai", isFreeOption: false, docsNote: "Optional OpenAI API fallback" },
      openstreetmap: { category: "discovery", isFreeOption: true, docsNote: "Free public business discovery via Nominatim + Overpass" },
      google_places: { category: "discovery", isFreeOption: false, docsNote: "Google Maps Platform Places API (New)" },
      google_calendar: { category: "calendar", isFreeOption: true, docsNote: "Google Calendar OAuth 2.0 + FreeBusy + Event Creation" },
      gmail_smtp: { category: "messaging", isFreeOption: true, docsNote: "Gmail OAuth or free App Password / SMTP delivery" },
      whatsapp: { category: "messaging", isFreeOption: false, docsNote: "Meta WhatsApp Business Cloud API (opt-in only)" },
      exotel: { category: "telephony", isFreeOption: false, docsNote: "India TRAI/DLT/DND-compliant callback calling" },
      twilio: { category: "telephony", isFreeOption: false, docsNote: "US / Global consent-based callback calling" },
      supabase: { category: "database", isFreeOption: true, docsNote: "Supabase PostgreSQL & Auth (SQLite active locally until set)" },
    };

    return (
      this.db
        .prepare("SELECT * FROM integration_credentials WHERE organization_id = ? ORDER BY provider ASC")
        .all(this.orgId) as Record<string, unknown>[]
    ).map((row) => {
      const provider = String(row.provider);
      const decrypted = decryptJson(row.encrypted_config as string | null);
      const masked: Record<string, string> = {};
      for (const [k, v] of Object.entries(decrypted)) {
        masked[k] = k.toLowerCase().includes("url") || k.toLowerCase().includes("model") || k.toLowerCase().includes("host") || k.toLowerCase().includes("port") || k.toLowerCase().includes("email")
          ? v
          : maskSecret(v);
      }
      const meta = metaByProvider[provider] || {
        category: "ai",
        isFreeOption: false,
        docsNote: "Integration configuration",
      };
      return {
        provider,
        displayName: String(row.display_name),
        category: meta.category,
        status: row.status as IntegrationStatusRecord["status"],
        isFreeOption: meta.isFreeOption,
        usageCount: Number(row.usage_count || 0),
        lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
        lastError: row.last_error ? String(row.last_error) : null,
        maskedConfig: masked,
        docsNote: meta.docsNote,
      };
    });
  }

  saveIntegrationSecret(
    provider: string,
    secrets: Record<string, string>,
    actorUserId?: string
  ) {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(secrets)) {
      if (v && v.trim()) clean[k] = v.trim();
    }
    const existing = this.getDecryptedProviderConfig(provider);
    const merged = { ...existing, ...clean };
    const encrypted = encryptJson(merged);

    this.db
      .prepare(
        `UPDATE integration_credentials
         SET encrypted_config = ?, status = 'configured', last_error = NULL,
             last_synced_at = datetime('now'), updated_at = datetime('now')
         WHERE organization_id = ? AND provider = ?`
      )
      .run(encrypted, this.orgId, provider);

    this.logAudit(actorUserId ?? null, "integration.configured", "integration", provider, {
      keysUpdated: Object.keys(clean),
    });
  }

  disconnectIntegration(provider: string, actorUserId?: string) {
    this.db
      .prepare(
        `UPDATE integration_credentials
         SET encrypted_config = NULL, status = 'disconnected', last_error = NULL, updated_at = datetime('now')
         WHERE organization_id = ? AND provider = ?`
      )
      .run(this.orgId, provider);
    if (provider === "google_calendar") {
      this.updateCalendarSettings(
        { provider: "local_ics", status: "disconnected", accountEmail: null },
        actorUserId
      );
    }
    this.logAudit(actorUserId ?? null, "integration.disconnected", "integration", provider, {});
  }

  getDecryptedProviderConfig(provider: string): Record<string, string> {
    const row = this.db
      .prepare(
        "SELECT encrypted_config FROM integration_credentials WHERE organization_id = ? AND provider = ?"
      )
      .get(this.orgId, provider) as { encrypted_config?: string | null } | undefined;
    return decryptJson(row?.encrypted_config);
  }

  incrementIntegrationUsage(provider: string, delta = 1) {
    this.db
      .prepare(
        `UPDATE integration_credentials
         SET usage_count = usage_count + ?, last_synced_at = datetime('now'), updated_at = datetime('now')
         WHERE organization_id = ? AND provider = ?`
      )
      .run(delta, this.orgId, provider);
  }

  listWorkflows(): AutomationWorkflowRecord[] {
    return (
      this.db
        .prepare("SELECT * FROM automation_workflows WHERE organization_id = ? ORDER BY created_at ASC")
        .all(this.orgId) as Record<string, unknown>[]
    ).map((w) => ({
      id: String(w.id),
      name: String(w.name),
      triggerEvent: String(w.trigger_event),
      actionType: String(w.action_type),
      config: parseJson(w.config, {}),
      isEnabled: Boolean(w.is_enabled),
      runCount: Number(w.run_count || 0),
      lastRunAt: w.last_run_at ? String(w.last_run_at) : null,
    }));
  }

  toggleWorkflow(workflowId: string, enabled: boolean, actorUserId?: string) {
    this.db
      .prepare("UPDATE automation_workflows SET is_enabled = ? WHERE id = ? AND organization_id = ?")
      .run(enabled ? 1 : 0, workflowId, this.orgId);
    this.logAudit(actorUserId ?? null, "workflow.toggled", "automation_workflow", workflowId, {
      enabled,
    });
  }

  enqueueJob(jobType: string, payload: Record<string, unknown>): string {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO background_jobs (id, organization_id, job_type, payload, status)
         VALUES (?, ?, ?, ?, 'queued')`
      )
      .run(id, this.orgId, jobType, JSON.stringify(payload));
    return id;
  }

  listJobs(): BackgroundJobRecord[] {
    return (
      this.db
        .prepare("SELECT * FROM background_jobs WHERE organization_id = ? ORDER BY datetime(created_at) DESC LIMIT 40")
        .all(this.orgId) as Record<string, unknown>[]
    ).map((j) => ({
      id: String(j.id),
      jobType: String(j.job_type),
      payload: parseJson(j.payload, {}),
      status: j.status as BackgroundJobRecord["status"],
      attempts: Number(j.attempts),
      maxAttempts: Number(j.max_attempts),
      lastError: j.last_error ? String(j.last_error) : null,
      scheduledAt: String(j.scheduled_at),
      completedAt: j.completed_at ? String(j.completed_at) : null,
      createdAt: String(j.created_at),
    }));
  }

  async processQueuedJobs(limit = 5, actorUserId?: string): Promise<{ processed: number; failed: number }> {
    const queued = this.db
      .prepare(
        `SELECT * FROM background_jobs
         WHERE organization_id = ? AND status = 'queued' AND attempts < max_attempts
         ORDER BY datetime(scheduled_at) ASC LIMIT ?`
      )
      .all(this.orgId, limit) as Record<string, unknown>[];

    let processed = 0;
    let failed = 0;

    for (const job of queued) {
      const jobId = String(job.id);
      const jobType = String(job.job_type);
      const payload = parseJson<Record<string, string>>(job.payload, {});
      this.db
        .prepare(
          "UPDATE background_jobs SET status = 'running', attempts = attempts + 1, started_at = datetime('now') WHERE id = ?"
        )
        .run(jobId);

      try {
        if (jobType === "research_lead" && payload.leadId) {
          await this.runBusinessResearch(payload.leadId, {
            provider: (payload.provider as AIProviderType) || undefined,
            actorUserId,
          });
        } else if (jobType === "rescore_all") {
          this.rescoreAllLeads(actorUserId);
        }
        this.db
          .prepare(
            "UPDATE background_jobs SET status = 'completed', completed_at = datetime('now') WHERE id = ?"
          )
          .run(jobId);
        processed++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Job failed";
        const attempts = Number(job.attempts) + 1;
        const maxAttempts = Number(job.max_attempts);
        this.db
          .prepare(
            "UPDATE background_jobs SET status = ?, last_error = ? WHERE id = ?"
          )
          .run(attempts >= maxAttempts ? "failed" : "queued", msg, jobId);
        failed++;
      }
    }

    return { processed, failed };
  }

  addActivity(
    leadId: string,
    activityType: string,
    title: string,
    description: string | null,
    metadata: Record<string, unknown>,
    actorUserId?: string
  ) {
    this.db
      .prepare(
        `INSERT INTO activities (id, organization_id, lead_id, actor_user_id, activity_type, title, description, metadata)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        this.orgId,
        leadId,
        actorUserId ?? null,
        activityType,
        title,
        description,
        JSON.stringify(metadata)
      );
    this.db
      .prepare("UPDATE leads SET last_activity_at = datetime('now') WHERE id = ?")
      .run(leadId);
  }

  logAudit(
    actorUserId: string | null,
    action: string,
    entityType: string,
    entityId: string | null,
    details: Record<string, unknown>
  ) {
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, organization_id, actor_user_id, action, entity_type, entity_id, details)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        this.orgId,
        actorUserId,
        action,
        entityType,
        entityId,
        JSON.stringify(details)
      );
  }

  listAuditLogs(limit = 50): AuditLogRecord[] {
    return (
      this.db
        .prepare(
          `SELECT a.*, u.email as actor_email
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.actor_user_id
           WHERE a.organization_id = ?
           ORDER BY datetime(a.created_at) DESC LIMIT ?`
        )
        .all(this.orgId, limit) as Record<string, unknown>[]
    ).map((r) => ({
      id: String(r.id),
      actorEmail: r.actor_email ? String(r.actor_email) : null,
      action: String(r.action),
      entityType: String(r.entity_type),
      entityId: r.entity_id ? String(r.entity_id) : null,
      details: parseJson(r.details, {}),
      createdAt: String(r.created_at),
    }));
  }

  // =========================================================================
  // Mappers
  // =========================================================================

  private mapLeadBase(r: Record<string, unknown>): LeadRecord {
    return {
      id: String(r.id),
      organizationId: String(r.organization_id),
      discoveryRunId: r.discovery_run_id ? String(r.discovery_run_id) : null,
      externalPlaceId: r.external_place_id ? String(r.external_place_id) : null,
      businessName: String(r.business_name),
      industry: String(r.industry),
      category: r.category ? String(r.category) : null,
      country: String(r.country),
      countryCode: String(r.country_code),
      state: r.state ? String(r.state) : null,
      city: String(r.city),
      address: r.address ? String(r.address) : null,
      normalizedDomain: r.normalized_domain ? String(r.normalized_domain) : null,
      websiteUrl: r.website_url ? String(r.website_url) : null,
      googleMapsUrl: r.google_maps_url ? String(r.google_maps_url) : null,
      instagramUrl: r.instagram_url ? String(r.instagram_url) : null,
      facebookUrl: r.facebook_url ? String(r.facebook_url) : null,
      linkedinUrl: r.linkedin_url ? String(r.linkedin_url) : null,
      rating: typeof r.rating === "number" ? r.rating : null,
      reviewCount: Number(r.review_count || 0),
      businessSize: r.business_size ? String(r.business_size) : null,
      businessStatus: String(r.business_status || "operational"),
      sourceProvider: String(r.source_provider || "openstreetmap"),
      fieldSources: parseJson(r.field_sources, {}),
      consentStatus: r.consent_status as ConsentStatus,
      consentRecordedAt: r.consent_recorded_at ? String(r.consent_recorded_at) : null,
      pipelineStage: r.pipeline_stage as PipelineStage,
      marketCurrency: String(r.market_currency || "INR"),
      timezone: String(r.timezone || "Asia/Kolkata"),
      estimatedDealValue: Number(r.estimated_deal_value || 0),
      isDemo: Boolean(r.is_demo),
      lastActivityAt: String(r.last_activity_at),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private mapContact(c: Record<string, unknown>): LeadContact {
    return {
      id: String(c.id),
      leadId: String(c.lead_id),
      contactName: c.contact_name ? String(c.contact_name) : null,
      roleTitle: c.role_title ? String(c.role_title) : null,
      email: c.email ? String(c.email) : null,
      phone: c.phone ? String(c.phone) : null,
      normalizedPhone: c.normalized_phone ? String(c.normalized_phone) : null,
      whatsappNumber: c.whatsapp_number ? String(c.whatsapp_number) : null,
      source: String(c.source),
      isPrimary: Boolean(c.is_primary),
      isVerified: Boolean(c.is_verified),
      dndChecked: Boolean(c.dnd_checked),
      dndStatus: c.dnd_status as LeadContact["dndStatus"],
    };
  }

  private mapResearch(r: Record<string, unknown>): BusinessResearchReport {
    return {
      id: String(r.id),
      leadId: String(r.lead_id),
      aiProvider: r.ai_provider as AIProviderType,
      aiModel: String(r.ai_model),
      websiteReachable: Boolean(r.website_reachable),
      httpStatus: typeof r.http_status === "number" ? r.http_status : null,
      httpsEnabled: Boolean(r.https_enabled),
      loadTimeMs: typeof r.load_time_ms === "number" ? r.load_time_ms : null,
      mobileViewport: Boolean(r.mobile_viewport),
      robotsTxtAllowed: Boolean(r.robots_txt_allowed),
      websiteQualitySummary: String(r.website_quality_summary),
      socialPresenceSummary: String(r.social_presence_summary),
      brandingConsistencySummary: String(r.branding_consistency_summary),
      businessPositioning: String(r.business_positioning),
      verifiedFindings: parseJson(r.verified_findings, []),
      assumptions: parseJson(r.assumptions, []),
      marketingOpportunities: parseJson(r.marketing_opportunities, []),
      automationOpportunities: parseJson(r.automation_opportunities, []),
      recommendedServices: parseJson(r.recommended_services, []),
      createdAt: String(r.created_at),
    };
  }

  private mapScore(s: Record<string, unknown>): LeadScoreRecord {
    return {
      id: String(s.id),
      leadId: String(s.lead_id),
      totalScore: Number(s.total_score),
      businessFitScore: Number(s.business_fit_score),
      buyingIntentScore: Number(s.buying_intent_score),
      priorityTier: s.priority_tier as LeadScoreRecord["priorityTier"],
      factorBreakdown: parseJson(s.factor_breakdown, {}),
      explanation: String(s.explanation),
      scoredBy: String(s.scored_by),
      createdAt: String(s.created_at),
    };
  }

  private mapActivity(a: Record<string, unknown>): ActivityRecord {
    return {
      id: String(a.id),
      leadId: String(a.lead_id),
      activityType: String(a.activity_type),
      title: String(a.title),
      description: a.description ? String(a.description) : null,
      metadata: parseJson(a.metadata, {}),
      createdAt: String(a.created_at),
    };
  }
}

export function getRepo(orgId = DEFAULT_ORG_ID): AgencyRepository {
  return new AgencyRepository(getSqliteDb(), orgId);
}
