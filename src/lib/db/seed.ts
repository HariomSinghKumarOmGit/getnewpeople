import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { hashPassword } from "@/lib/auth/crypto";

export const DEFAULT_ORG_ID = "00000000-0000-4000-8000-000000000001";
export const DEFAULT_ADMIN_ID = "00000000-0000-4000-8000-000000000010";

function daysFromNowIso(daysOffset: number, hour = 11, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function addMinutesIso(iso: string, mins: number): string {
  return new Date(new Date(iso).getTime() + mins * 60_000).toISOString();
}

export function ensureBootstrapData(db: DatabaseSync): void {
  const existingOrg = db
    .prepare("SELECT id FROM organizations WHERE id = ?")
    .get(DEFAULT_ORG_ID);

  if (!existingOrg) {
    db.prepare(
      `INSERT INTO organizations (id, name, slug, primary_market, default_currency, default_timezone)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      DEFAULT_ORG_ID,
      "GrowthForge Digital Agency",
      "growthforge-agency",
      "IN",
      "INR",
      "Asia/Kolkata"
    );
  }

  const existingAdmin = db
    .prepare("SELECT id FROM users WHERE id = ?")
    .get(DEFAULT_ADMIN_ID);

  if (!existingAdmin) {
    db.prepare(
      `INSERT INTO users (id, organization_id, email, full_name, role, password_hash)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      DEFAULT_ADMIN_ID,
      DEFAULT_ORG_ID,
      "founder@agencyos.local",
      "Agency Founder",
      "owner",
      hashPassword("agencyos-demo-2026")
    );
  }

  const existingCal = db
    .prepare("SELECT id FROM calendar_integrations WHERE organization_id = ?")
    .get(DEFAULT_ORG_ID);
  if (!existingCal) {
    db.prepare(
      `INSERT INTO calendar_integrations (
        id, organization_id, provider, account_email, calendar_id,
        working_days, working_hours_start, working_hours_end,
        meeting_duration_minutes, buffer_minutes, break_windows,
        min_notice_hours, max_bookings_per_day, timezone, status
      ) VALUES (?, ?, 'local_ics', 'founder@agencyos.local', 'primary', '[1,2,3,4,5,6]', '10:00', '18:00', 30, 15, '[{"start":"13:30","end":"14:15"}]', 2, 6, 'Asia/Kolkata', 'connected')`
    ).run(crypto.randomUUID(), DEFAULT_ORG_ID);
  }

  seedDefaultIntegrations(db);
  seedDefaultWorkflows(db);
}

function seedDefaultIntegrations(db: DatabaseSync): void {
  const providers = [
    ["local_heuristic", "Local Decision & Heuristic Engine", "configured", { mode: "Zero-cost deterministic engine" }],
    ["ollama", "Local AI (Ollama)", process.env.OLLAMA_BASE_URL ? "configured" : "disconnected", { endpoint: process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434" }],
    ["gemini", "Google Gemini API (@google/genai)", process.env.GEMINI_API_KEY ? "configured" : "disconnected", { model: process.env.GEMINI_MODEL || "gemini-4-hydrogen" }],
    ["openai", "OpenAI API (Optional)", process.env.OPENAI_API_KEY ? "configured" : "disconnected", { model: process.env.OPENAI_MODEL || "gpt-4o-mini" }],
    ["openstreetmap", "OpenStreetMap Overpass (Free Discovery)", "connected", { mode: "Free public business discovery" }],
    ["google_places", "Google Places API", process.env.GOOGLE_PLACES_API_KEY ? "configured" : "disconnected", { quotaTier: "Google Maps Platform" }],
    ["google_calendar", "Google Calendar OAuth", process.env.GOOGLE_CLIENT_ID ? "configured" : "disconnected", { scope: "calendar.events + freebusy" }],
    ["gmail_smtp", "Gmail OAuth / Free SMTP", process.env.SMTP_USER ? "configured" : "disconnected", { host: process.env.SMTP_HOST || "smtp.gmail.com" }],
    ["whatsapp", "WhatsApp Business Cloud API", process.env.WHATSAPP_ACCESS_TOKEN ? "configured" : "disconnected", { policy: "Opt-in & template compliant" }],
    ["exotel", "Exotel Telephony (India TRAI/DLT)", process.env.EXOTEL_API_KEY ? "configured" : "disconnected", { compliance: "DND & Consent check enforced" }],
    ["twilio", "Twilio Telephony (US / Global)", process.env.TWILIO_ACCOUNT_SID ? "configured" : "disconnected", { compliance: "TCPA callback consent enforced" }],
    ["supabase", "Supabase PostgreSQL & Auth", process.env.NEXT_PUBLIC_SUPABASE_URL ? "configured" : "disconnected", { fallback: "Local SQLite active" }],
  ] as const;

  const stmt = db.prepare(
    `INSERT OR IGNORE INTO integration_credentials (id, organization_id, provider, display_name, status, public_metadata)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const [provider, displayName, status, meta] of providers) {
    stmt.run(
      crypto.randomUUID(),
      DEFAULT_ORG_ID,
      provider,
      displayName,
      status,
      JSON.stringify(meta)
    );
  }
}

function seedDefaultWorkflows(db: DatabaseSync): void {
  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM automation_workflows WHERE organization_id = ?")
    .get(DEFAULT_ORG_ID) as { cnt: number };
  if (existing.cnt > 0) return;

  const workflows = [
    [
      "Auto-Audit Website on Lead Discovery",
      "lead.discovered",
      "queue_website_research",
      { inspectRobotsTxt: true, runScoringAfter: true },
      1,
    ],
    [
      "Score & Prioritize After Research",
      "research.completed",
      "recalculate_lead_score",
      { thresholdHighPriority: 80 },
      1,
    ],
    [
      "Queue Day-3 Permitted Email Follow-Up",
      "outreach.sent",
      "schedule_followup_if_no_opt_out",
      { delayDays: 3, respectSuppression: true },
      1,
    ],
    [
      "Sync Confirmed Appointments to Calendar",
      "appointment.confirmed",
      "sync_calendar_event",
      { sendConfirmationEmail: true },
      1,
    ],
  ] as const;

  const stmt = db.prepare(
    `INSERT INTO automation_workflows (id, organization_id, name, trigger_event, action_type, config, is_enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const [name, trigger, action, config, enabled] of workflows) {
    stmt.run(
      crypto.randomUUID(),
      DEFAULT_ORG_ID,
      name,
      trigger,
      action,
      JSON.stringify(config),
      enabled
    );
  }
}

export function seedDemoWorkspace(db: DatabaseSync): { inserted: number } {
  ensureBootstrapData(db);

  const demoCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM leads WHERE organization_id = ? AND is_demo = 1")
    .get(DEFAULT_ORG_ID) as { cnt: number };
  if (demoCountRow.cnt > 0) {
    return { inserted: 0 };
  }

  const runId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO discovery_runs (id, organization_id, provider, country, state, city, industry, keywords, status, discovered_count, deduplicated_count, created_by)
     VALUES (?, ?, 'demo_seed', 'Multi-Region', 'Noida / Austin / London / Dubai', 'Multi-City', 'Multi-Industry', 'High-intent agency prospects', 'completed', 8, 8, ?)`
  ).run(runId, DEFAULT_ORG_ID, DEFAULT_ADMIN_ID);

  const demoLeads = [
    {
      id: "10000000-0000-4000-8000-000000000001",
      businessName: "[DEMO] Skyline Estates Noida",
      industry: "Real Estate Agencies",
      category: "Residential & Commercial Brokerage",
      country: "India",
      countryCode: "IN",
      state: "Uttar Pradesh",
      city: "Noida",
      address: "Sector 62, Noida, Uttar Pradesh 201309",
      domain: "skylineestatesnoida.example",
      website: "https://skylineestatesnoida.example",
      instagram: "https://instagram.com/skylineestatesnoida",
      facebook: "https://facebook.com/skylineestatesnoida",
      linkedin: null,
      rating: 4.4,
      reviewCount: 118,
      size: "11-25 employees",
      source: "google_places",
      consent: "callback_requested",
      stage: "Meeting Scheduled",
      currency: "INR",
      tz: "Asia/Kolkata",
      estValue: 75000,
      collected: 0,
      contactName: "Rohan Malhotra",
      role: "Managing Partner",
      email: "rohan@skylineestatesnoida.example",
      phone: "+91 98110 23456",
      normPhone: "+919811023456",
      score: 91,
      fitScore: 89,
      intentScore: 94,
      tier: "High priority",
      websiteSummary:
        "Desktop-first brochure site lacks mobile property filter UX, fast inquiry routing, and automated WhatsApp follow-up.",
      socialSummary:
        "Active Instagram handle present, but reels cadence is irregular and links directly to a generic homepage.",
      verifiedFindings: [
        "Google listing shows 4.4★ across 118 reviews in Sector 62 Noida",
        "Official website URL and Instagram handle publicly listed",
        "Prospect explicitly requested a callback after initial email outreach",
      ],
      assumptions: [
        "Estimated monthly inquiry drop-off inferred from non-sticky mobile CTA layout",
      ],
      mktOpps: [
        "Property listing UX & landing page conversion redesign",
        "Instagram Reels local buyer funnel + Meta lead ads",
      ],
      autoOpps: [
        "Automated WhatsApp & CRM inquiry capture for site-visit requests",
      ],
      services: ["Website Redesign", "Social Media Marketing", "AI & Business Automation"],
      qualification: {
        requestedService: "Website Redesign + Lead Automation",
        budget: "₹65,000–₹85,000",
        timeline: "Within 30 days",
        decisionMaker: "yes",
        interest: "high",
        preferredTime: "Tomorrow 11:30 AM IST",
        summary:
          "Managing Partner confirmed budget of ₹65,000–₹85,000 to rebuild property listing pages and automate Noida site-visit booking.",
      },
      appointmentOffsetDays: 0,
      appointmentHour: 15,
      appointmentStatus: "confirmed",
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      businessName: "[DEMO] Apex Smile Dental Studio",
      industry: "Dental Clinics",
      category: "Cosmetic & Implant Dentistry",
      country: "United States",
      countryCode: "US",
      state: "Texas",
      city: "Austin",
      address: "420 Congress Ave, Austin, TX 78701",
      domain: "apexsmileaustin.example",
      website: "https://apexsmileaustin.example",
      instagram: "https://instagram.com/apexsmileaustin",
      facebook: null,
      linkedin: "https://linkedin.com/company/apexsmileaustin",
      rating: 4.8,
      reviewCount: 242,
      size: "10-20 employees",
      source: "google_places",
      consent: "opted_in",
      stage: "Qualified",
      currency: "USD",
      tz: "America/New_York",
      estValue: 4800,
      collected: 0,
      contactName: "Dr. Elena Brooks",
      role: "Clinic Director",
      email: "elena@apexsmileaustin.example",
      phone: "+1 512-555-0194",
      normPhone: "+15125550194",
      score: 93,
      fitScore: 91,
      intentScore: 90,
      tier: "High priority",
      websiteSummary:
        "High patient trust (242 Google reviews) but outdated appointment form requires manual receptionist callbacks.",
      socialSummary:
        "Instagram has before/after cases without consistent video storytelling or paid retargeting.",
      verifiedFindings: [
        "4.8★ rating across 242 patient reviews in Austin, TX",
        "Opted in via agency website form for a high-ticket redesign audit",
      ],
      assumptions: [
        "Cosmetic implant patient LTV justifies $4,500+ website + social retainer",
      ],
      mktOpps: [
        "High-converting implant & Invisalign landing funnel",
        "Instagram Reels + local Google Ads social proof campaign",
      ],
      autoOpps: [
        "2-way SMS/calendar patient booking reminder & no-show reduction workflow",
      ],
      services: ["Website Redesign", "Social Media Marketing", "Lead Generation & Ads"],
      qualification: {
        requestedService: "Website Redesign + Social Media Retainer",
        budget: "$4,000–$6,000",
        timeline: "Immediate (2 weeks)",
        decisionMaker: "yes",
        interest: "high",
        preferredTime: "Thursday 10:00 AM EST / 8:30 PM IST",
        summary:
          "Clinic Director wants a conversion-focused dental redesign and Instagram growth retainer; ready to review proposal this week.",
      },
      appointmentOffsetDays: 1,
      appointmentHour: 17,
      appointmentStatus: "awaiting_confirmation",
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      businessName: "[DEMO] Aura Dental & Implant Center",
      industry: "Dental Clinics",
      category: "Multi-Specialty Dental Care",
      country: "India",
      countryCode: "IN",
      state: "Karnataka",
      city: "Bengaluru",
      address: "Indiranagar 100 Feet Rd, Bengaluru 560038",
      domain: "auradentalblr.example",
      website: "https://auradentalblr.example",
      instagram: "https://instagram.com/auradentalblr",
      facebook: "https://facebook.com/auradentalblr",
      linkedin: null,
      rating: 4.6,
      reviewCount: 164,
      size: "6-15 employees",
      source: "openstreetmap",
      consent: "opted_in",
      stage: "Proposal Sent",
      currency: "INR",
      tz: "Asia/Kolkata",
      estValue: 110000,
      collected: 0,
      contactName: "Dr. Karthik Nair",
      role: "Founder",
      email: "karthik@auradentalblr.example",
      phone: "+91 98450 67123",
      normPhone: "+919845067123",
      score: 88,
      fitScore: 86,
      intentScore: 89,
      tier: "High priority",
      websiteSummary:
        "Slow WordPress template with broken mobile booking drawer; strong clinical reputation in Indiranagar.",
      socialSummary:
        "Regular clinic photos on Instagram but zero Reels or WhatsApp instant consultation flow.",
      verifiedFindings: [
        "Completed discovery consultation on Google Calendar",
        "Verified Indiranagar business presence and Instagram URL",
      ],
      assumptions: ["Proposal conversion likely within 7 days based on urgency"],
      mktOpps: ["Complete website rebuild + Local SEO for Indiranagar dental searches"],
      autoOpps: ["WhatsApp appointment confirmation & recall automation"],
      services: ["Website Development", "SEO Services", "AI & Business Automation"],
      qualification: {
        requestedService: "Website Development + Local SEO",
        budget: "₹95,000–₹1,20,000",
        timeline: "This month",
        decisionMaker: "yes",
        interest: "high",
        preferredTime: "Completed",
        summary:
          "Completed consultation; ₹1,10,000 proposal sent covering web rebuild, local SEO, and WhatsApp patient booking.",
      },
      appointmentOffsetDays: -1,
      appointmentHour: 12,
      appointmentStatus: "completed",
    },
    {
      id: "10000000-0000-4000-8000-000000000004",
      businessName: "[DEMO] Kensington Brick & Mortar",
      industry: "Real Estate Agencies",
      category: "Luxury Property Advisory",
      country: "United Kingdom",
      countryCode: "GB",
      state: "England",
      city: "London",
      address: "88 Gloucester Rd, South Kensington, London SW7",
      domain: "kensingtonbrick.example",
      website: "https://kensingtonbrick.example",
      instagram: "https://instagram.com/kensingtonbrick",
      facebook: null,
      linkedin: "https://linkedin.com/company/kensingtonbrick",
      rating: 4.7,
      reviewCount: 89,
      size: "15-30 employees",
      source: "google_places",
      consent: "opted_in",
      stage: "Won",
      currency: "GBP",
      tz: "Europe/London",
      estValue: 3200,
      collected: 3200,
      contactName: "Oliver Bennett",
      role: "Head of Growth",
      email: "oliver@kensingtonbrick.example",
      phone: "+44 20 7946 0921",
      normPhone: "+442079460921",
      score: 95,
      fitScore: 92,
      intentScore: 96,
      tier: "High priority",
      websiteSummary:
        "Modern editorial redesign delivered with interactive South Kensington neighborhood guides.",
      socialSummary: "LinkedIn & Instagram property walkthrough funnel active.",
      verifiedFindings: ["Signed retainer for Web Redesign + Social Content"],
      assumptions: [],
      mktOpps: ["Ongoing social video campaigns for international buyers"],
      autoOpps: ["Automated CRM routing for overseas investor leads"],
      services: ["Website Redesign", "Social Media Marketing"],
      qualification: null,
      appointmentOffsetDays: -3,
      appointmentHour: 16,
      appointmentStatus: "completed",
    },
    {
      id: "10000000-0000-4000-8000-000000000005",
      businessName: "[DEMO] Atelier Kraft Interiors",
      industry: "Interior Designers",
      category: "Turnkey Residential Interiors",
      country: "India",
      countryCode: "IN",
      state: "Maharashtra",
      city: "Mumbai",
      address: "Bandra West, Mumbai, Maharashtra 400050",
      domain: "atelierkraftmumbai.example",
      website: "https://atelierkraftmumbai.example",
      instagram: "https://instagram.com/atelierkraftmumbai",
      facebook: null,
      linkedin: null,
      rating: 4.5,
      reviewCount: 74,
      size: "8-15 employees",
      source: "openstreetmap",
      consent: "permitted_b2b",
      stage: "Outreach Sent",
      currency: "INR",
      tz: "Asia/Kolkata",
      estValue: 90000,
      collected: 0,
      contactName: "Meera Kapoor",
      role: "Principal Designer",
      email: "meera@atelierkraftmumbai.example",
      phone: "+91 98201 44589",
      normPhone: "+919820144589",
      score: 76,
      fitScore: 81,
      intentScore: 42,
      tier: "Potential opportunity",
      websiteSummary:
        "Portfolio images are heavy unoptimized JPEGs; lacks consultation pricing estimator or project quiz.",
      socialSummary:
        "Strong visual aesthetic on Instagram (14k followers implied in profile metadata) without link-in-bio funnel.",
      verifiedFindings: [
        "Public Instagram and portfolio site verified in Bandra West",
      ],
      assumptions: [
        "Interactive project estimate funnel could capture qualified Bandra homeowner leads",
      ],
      mktOpps: ["Portfolio speed + conversion redesign", "Instagram Reels walkthroughs"],
      autoOpps: ["Budget pre-qualification form connected to Google Calendar"],
      services: ["Website Redesign", "Social Media Marketing"],
      qualification: null,
      appointmentOffsetDays: null,
      appointmentHour: null,
      appointmentStatus: null,
    },
    {
      id: "10000000-0000-4000-8000-000000000006",
      businessName: "[DEMO] Palm Crest Aesthetic Lounge",
      industry: "Hospitals & Clinics",
      category: "Dermatology & Aesthetics",
      country: "United Arab Emirates",
      countryCode: "AE",
      state: "Dubai",
      city: "Dubai",
      address: "Jumeirah 1, Al Wasl Rd, Dubai",
      domain: "palmcrestdubai.example",
      website: "https://palmcrestdubai.example",
      instagram: "https://instagram.com/palmcrestdubai",
      facebook: null,
      linkedin: "https://linkedin.com/company/palmcrestdubai",
      rating: 4.9,
      reviewCount: 310,
      size: "20-40 employees",
      source: "google_places",
      consent: "permitted_b2b",
      stage: "Ready for Outreach",
      currency: "AED",
      tz: "Asia/Dubai",
      estValue: 18500,
      collected: 0,
      contactName: "Layla Al Mansoor",
      role: "Marketing Lead",
      email: "layla@palmcrestdubai.example",
      phone: "+971 50 555 0148",
      normPhone: "+971505550148",
      score: 83,
      fitScore: 88,
      intentScore: 55,
      tier: "High priority",
      websiteSummary:
        "Bilingual EN/AR landing experience needs faster booking widget and WhatsApp concierge.",
      socialSummary: "High review volume; Instagram shows steady clinic posts.",
      verifiedFindings: ["310 Google reviews at 4.9★ in Jumeirah, Dubai"],
      assumptions: ["High average treatment value suits international agency retainer"],
      mktOpps: ["Luxury clinic website UX + Instagram social retainers"],
      autoOpps: ["WhatsApp VIP consultation concierge"],
      services: ["Website Redesign", "Social Media Marketing", "AI & Business Automation"],
      qualification: null,
      appointmentOffsetDays: null,
      appointmentHour: null,
      appointmentStatus: null,
    },
    {
      id: "10000000-0000-4000-8000-000000000007",
      businessName: "[DEMO] Harbour Strength Collective",
      industry: "Gyms & Fitness Studios",
      category: "Boutique Strength & Conditioning",
      country: "Australia",
      countryCode: "AU",
      state: "New South Wales",
      city: "Sydney",
      address: "112 Crown St, Surry Hills, NSW 2010",
      domain: "harbourstrength.example",
      website: null,
      instagram: "https://instagram.com/harbourstrength",
      facebook: null,
      linkedin: null,
      rating: 4.3,
      reviewCount: 62,
      size: "5-10 employees",
      source: "openstreetmap",
      consent: "unknown",
      stage: "Researched",
      currency: "AUD",
      tz: "Australia/Sydney",
      estValue: 4200,
      collected: 0,
      contactName: null,
      role: null,
      email: null,
      phone: "+61 2 8000 0192",
      normPhone: "+61280000192",
      score: 68,
      fitScore: 76,
      intentScore: 25,
      tier: "Potential opportunity",
      websiteSummary:
        "No official website URL listed in directory — prime candidate for Website Development + Trial Booking Funnel.",
      socialSummary: "Instagram only; missing centralized class trial funnel.",
      verifiedFindings: ["No official website listed on OpenStreetMap/directory record"],
      assumptions: ["Missing website indicates immediate Website Development opportunity"],
      mktOpps: ["New conversion website + 7-day pass social ad funnel"],
      autoOpps: ["Automated trial reminder sequence"],
      services: ["Website Development", "Social Media Marketing"],
      qualification: null,
      appointmentOffsetDays: null,
      appointmentHour: null,
      appointmentStatus: null,
    },
    {
      id: "10000000-0000-4000-8000-000000000008",
      businessName: "[DEMO] Saffron Courtyard Bistro",
      industry: "Restaurants & Cafes",
      category: "Modern Indian Dining",
      country: "India",
      countryCode: "IN",
      state: "Haryana",
      city: "Gurugram",
      address: "CyberHub, DLF Phase 2, Gurugram 122002",
      domain: "saffroncourtyard.example",
      website: "https://saffroncourtyard.example",
      instagram: "https://instagram.com/saffroncourtyard",
      facebook: "https://facebook.com/saffroncourtyard",
      linkedin: null,
      rating: 4.1,
      reviewCount: 410,
      size: "25-50 employees",
      source: "csv_import",
      consent: "opted_out",
      stage: "Opted Out",
      currency: "INR",
      tz: "Asia/Kolkata",
      estValue: 45000,
      collected: 0,
      contactName: "Vikram Sethi",
      role: "Operations Manager",
      email: "vikram@saffroncourtyard.example",
      phone: "+91 99100 77812",
      normPhone: "+919910077812",
      score: 32,
      fitScore: 60,
      intentScore: 0,
      tier: "Low priority",
      websiteSummary: "Website live with PDF menu; contact opted out of outreach.",
      socialSummary: "Active food photography feed.",
      verifiedFindings: ["Prospect opted out via email unsubscribe reply — suppressed"],
      assumptions: [],
      mktOpps: [],
      autoOpps: [],
      services: ["Social Media Marketing"],
      qualification: null,
      appointmentOffsetDays: null,
      appointmentHour: null,
      appointmentStatus: null,
    },
  ];

  let inserted = 0;

  for (const item of demoLeads) {
    db.prepare(
      `INSERT INTO leads (
        id, organization_id, discovery_run_id, business_name, industry, category,
        country, country_code, state, city, address, normalized_domain, website_url,
        instagram_url, facebook_url, linkedin_url, rating, review_count, business_size,
        source_provider, field_sources, consent_status, pipeline_stage, market_currency,
        timezone, estimated_deal_value, is_demo, last_activity_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))`
    ).run(
      item.id,
      DEFAULT_ORG_ID,
      runId,
      item.businessName,
      item.industry,
      item.category,
      item.country,
      item.countryCode,
      item.state,
      item.city,
      item.address,
      item.domain,
      item.website,
      item.instagram,
      item.facebook,
      item.linkedin,
      item.rating,
      item.reviewCount,
      item.size,
      item.source,
      JSON.stringify({
        business_name: item.source,
        address: item.source,
        website_url: item.website ? item.source : "not_available",
        instagram_url: item.instagram ? "directory_verified" : "not_available",
      }),
      item.consent,
      item.stage,
      item.currency,
      item.tz,
      item.estValue
    );

    db.prepare(
      `INSERT INTO lead_contacts (
        id, organization_id, lead_id, contact_name, role_title, email, phone,
        normalized_phone, whatsapp_number, source, is_primary, is_verified, dnd_checked, dnd_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?)`
    ).run(
      crypto.randomUUID(),
      DEFAULT_ORG_ID,
      item.id,
      item.contactName,
      item.role,
      item.email,
      item.phone,
      item.normPhone,
      item.normPhone,
      item.source,
      item.email ? 1 : 0,
      item.consent === "opted_out" ? "dnd_registered" : "clear"
    );

    db.prepare(
      `INSERT INTO business_research (
        id, organization_id, lead_id, ai_provider, ai_model, website_reachable,
        http_status, https_enabled, load_time_ms, mobile_viewport, robots_txt_allowed,
        website_quality_summary, social_presence_summary, branding_consistency_summary,
        business_positioning, verified_findings, assumptions, marketing_opportunities,
        automation_opportunities, recommended_services
      ) VALUES (?, ?, ?, 'local_heuristic', 'agencyos-demo-inspector', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      DEFAULT_ORG_ID,
      item.id,
      item.website ? 1 : 0,
      item.website ? 200 : null,
      item.website ? 1 : 0,
      item.website ? 1420 : null,
      item.website ? 1 : 0,
      item.websiteSummary,
      item.socialSummary,
      "Consistent logo palette across Google Business profile and social avatar.",
      `${item.category} serving ${item.city}, ${item.country}.`,
      JSON.stringify(item.verifiedFindings),
      JSON.stringify(item.assumptions),
      JSON.stringify(item.mktOpps),
      JSON.stringify(item.autoOpps),
      JSON.stringify(item.services)
    );

    db.prepare(
      `INSERT INTO lead_scores (
        id, organization_id, lead_id, total_score, business_fit_score, buying_intent_score,
        priority_tier, factor_breakdown, explanation, scored_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'local_heuristic')`
    ).run(
      crypto.randomUUID(),
      DEFAULT_ORG_ID,
      item.id,
      item.score,
      item.fitScore,
      item.intentScore,
      item.tier,
      JSON.stringify({
        industry_relevance: { points: 14, max: 15, reason: `Core agency vertical: ${item.industry}` },
        service_compatibility: { points: 14, max: 15, reason: `Fits ${item.services.join(", ")}` },
        website_opportunity: { points: 17, max: 20, reason: item.websiteSummary },
        buying_intent: { points: Math.round(item.intentScore / 10), max: 10, reason: `Consent status: ${item.consent}` },
      }),
      `Fit Score ${item.fitScore}/100, Intent Score ${item.intentScore}/100 (${item.tier}).`
    );

    db.prepare(
      `INSERT INTO sales_pipeline (
        id, organization_id, lead_id, stage, owner_user_id, estimated_value, collected_revenue, currency
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      DEFAULT_ORG_ID,
      item.id,
      item.stage,
      DEFAULT_ADMIN_ID,
      item.estValue,
      item.collected,
      item.currency
    );

    db.prepare(
      `INSERT INTO activities (id, organization_id, lead_id, actor_user_id, activity_type, title, description)
       VALUES (?, ?, ?, ?, 'lead_discovered', ?, ?)`
    ).run(
      crypto.randomUUID(),
      DEFAULT_ORG_ID,
      item.id,
      DEFAULT_ADMIN_ID,
      `[DEMO] Discovered via ${item.source}`,
      `${item.businessName} added in ${item.city}, ${item.country}`
    );

    if (item.qualification) {
      const callId = crypto.randomUUID();
      const qualId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO call_sessions (id, organization_id, lead_id, provider, consent_verified, disclosure_played, status, duration_seconds, started_at, ended_at)
         VALUES (?, ?, ?, 'ai_simulator', 1, 1, 'completed', 214, datetime('now','-1 day'), datetime('now','-1 day','+4 minutes'))`
      ).run(callId, DEFAULT_ORG_ID, item.id);

      const turns = [
        {
          role: "assistant",
          text: `Hello ${item.contactName}, this is the virtual assistant calling on behalf of GrowthForge Digital Agency. You recently expressed interest in our services. Is this a convenient time for a quick conversation?`,
          timestamp: "00:00",
        },
        {
          role: "prospect",
          text: "Yes, go ahead. We need help upgrading our website and generating better inquiries.",
          timestamp: "00:14",
        },
        {
          role: "assistant",
          text: "Thank you. Do you have an estimated budget range and ideal start timeline in mind?",
          timestamp: "00:42",
        },
        {
          role: "prospect",
          text: `Yes, around ${item.qualification.budget} and we want to start ${item.qualification.timeline}. I'm the decision maker.`,
          timestamp: "01:05",
        },
      ];

      db.prepare(
        `INSERT INTO call_transcripts (id, organization_id, call_session_id, lead_id, consent_to_record, transcript_turns, raw_text, retention_days, expires_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, 90, datetime('now', '+90 days'))`
      ).run(
        crypto.randomUUID(),
        DEFAULT_ORG_ID,
        callId,
        item.id,
        JSON.stringify(turns),
        turns.map((t) => `${t.role.toUpperCase()}: ${t.text}`).join("\n")
      );

      db.prepare(
        `INSERT INTO qualifications (
          id, organization_id, lead_id, call_session_id, business_type, requested_service,
          has_existing_website, main_requirement, budget_range, budget_currency, timeline,
          decision_maker_status, interest_level, preferred_meeting_time, next_action, summary
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        qualId,
        DEFAULT_ORG_ID,
        item.id,
        callId,
        item.industry,
        item.qualification.requestedService,
        item.websiteSummary,
        item.qualification.budget,
        item.currency,
        item.qualification.timeline,
        item.qualification.decisionMaker,
        item.qualification.interest,
        item.qualification.preferredTime,
        "Schedule consultation & review design scope",
        item.qualification.summary
      );

      if (item.appointmentOffsetDays !== null && item.appointmentHour !== null) {
        const start = daysFromNowIso(item.appointmentOffsetDays, item.appointmentHour, 0);
        const end = addMinutesIso(start, 30);
        db.prepare(
          `INSERT INTO appointments (
            id, organization_id, lead_id, qualification_id, prospect_name, prospect_email,
            prospect_phone, meeting_type, start_time, end_time, prospect_timezone, status,
            prospect_agreed, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        ).run(
          crypto.randomUUID(),
          DEFAULT_ORG_ID,
          item.id,
          qualId,
          item.contactName || item.businessName,
          item.email,
          item.phone,
          item.qualification.requestedService,
          start,
          end,
          item.tz,
          item.appointmentStatus,
          item.qualification.summary
        );
      }
    }

    if (item.consent === "opted_out" && item.email) {
      db.prepare(
        `INSERT OR IGNORE INTO suppression_list (id, organization_id, lead_id, channel, identifier, reason, added_by)
         VALUES (?, ?, ?, 'all', ?, 'Prospect clicked unsubscribe / opted out', ?)`
      ).run(crypto.randomUUID(), DEFAULT_ORG_ID, item.id, item.email, DEFAULT_ADMIN_ID);
    }

    inserted++;
  }

  // Seed 2 outreach campaigns + messages + conversations + 2 proposals
  const campId = "20000000-0000-4000-8000-000000000001";
  db.prepare(
    `INSERT OR IGNORE INTO outreach_campaigns (
      id, organization_id, name, target_industry, target_market, channel, status,
      requires_manual_approval, approved_by, approved_at, sequence_steps
    ) VALUES (?, ?, ?, ?, 'ALL', 'email', 'active', 1, ?, datetime('now','-2 days'), ?)`
  ).run(
    campId,
    DEFAULT_ORG_ID,
    "[DEMO] Web Redesign & Social Growth — High-Fit Clinics & Real Estate",
    "Real Estate Agencies & Dental Clinics",
    DEFAULT_ADMIN_ID,
    JSON.stringify([
      { day: 1, label: "Day 1: Verified Website & Social Findings", templateHint: "Cite verified site/review observations only" },
      { day: 3, label: "Day 3: Brief Follow-Up (If No Opt-Out)", templateHint: "Share 1 concise redesign suggestion" },
      { day: 6, label: "Day 6: Final Polite Check-In", templateHint: "Offer easy opt-out or consultation slot" },
    ])
  );

  db.prepare(
    `INSERT OR IGNORE INTO outreach_messages (
      id, organization_id, campaign_id, lead_id, step_number, channel, subject, body,
      personalization_evidence, approval_status, delivery_status, sent_at, replied_at
    ) VALUES
      ('30000000-0000-4000-8000-000000000001', ?, ?, '10000000-0000-4000-8000-000000000001', 1, 'email',
       '[DEMO] Website & inquiry automation ideas for Skyline Estates Noida',
       'Hi Rohan,\n\nI noticed Skyline Estates Noida has 118+ strong reviews in Sector 62, and your Instagram feed is active—however your mobile property pages could convert inquiries much faster with a sticky visit-booking flow.\n\nIf useful, I can share a short 3-point teardown or schedule a 20-minute call.\n\nReply STOP anytime if you prefer not to receive follow-ups.',
       '["4.4★ across 118 reviews in Noida","Active Instagram handle verified"]', 'approved', 'positive_reply', datetime('now','-2 days'), datetime('now','-1 day')),
      ('30000000-0000-4000-8000-000000000002', ?, ?, '10000000-0000-4000-8000-000000000005', 1, 'email',
       '[DEMO] Portfolio speed & inquiry funnel for Atelier Kraft Interiors',
       'Hi Meera,\n\nLoved reviewing Atelier Kraft Interiors in Bandra West. Optimizing image delivery and adding a guided budget estimator before consultations could help pre-qualify Mumbai renovation inquiries.\n\nWould you like me to send a quick audit?',
       '["Verified Bandra West studio website","Instagram presence noted"]', 'approved', 'delivered', datetime('now','-1 day'), NULL),
      ('30000000-0000-4000-8000-000000000003', ?, ?, '10000000-0000-4000-8000-000000000006', 1, 'email',
       '[DEMO] Bilingual consultation flow for Palm Crest Aesthetic Lounge',
       'Hi Layla,\n\nCongratulations on 310 reviews at 4.9★ in Jumeirah. We help aesthetic clinics pair fast EN/AR landing pages with Instagram storytelling and WhatsApp booking concierge.\n\nHappy to share two case ideas if this is a priority.',
       '["4.9★ across 310 reviews in Dubai","Jumeirah clinic location verified"]', 'pending_approval', 'draft', NULL, NULL)`
  ).run(DEFAULT_ORG_ID, campId, DEFAULT_ORG_ID, campId, DEFAULT_ORG_ID, campId);

  db.prepare(
    `INSERT OR IGNORE INTO conversations (
      id, organization_id, lead_id, channel, direction, sender_label, subject, message_text, sentiment, requires_action
    ) VALUES
      ('40000000-0000-4000-8000-000000000001', ?, '10000000-0000-4000-8000-000000000001', 'email', 'inbound', 'Rohan Malhotra', 'Re: Website & inquiry automation ideas', 'Yes, please give me a callback tomorrow morning to discuss our Sector 62 property portal.', 'callback_requested', 1),
      ('40000000-0000-4000-8000-000000000002', ?, '10000000-0000-4000-8000-000000000002', 'web_form', 'inbound', 'Dr. Elena Brooks', 'Audit Request', 'Interested in redesigning our Austin dental implant pages and monthly Instagram Reels.', 'positive', 1),
      ('40000000-0000-4000-8000-000000000003', ?, '10000000-0000-4000-8000-000000000008', 'email', 'inbound', 'Vikram Sethi', 'Re: Menu & social', 'Not interested right now, please remove us from emails.', 'opt_out', 0)`
  ).run(DEFAULT_ORG_ID, DEFAULT_ORG_ID, DEFAULT_ORG_ID);

  db.prepare(
    `INSERT OR IGNORE INTO proposals (
      id, organization_id, lead_id, title, services, amount, currency, status, valid_until, notes
    ) VALUES
      ('50000000-0000-4000-8000-000000000001', ?, '10000000-0000-4000-8000-000000000003',
       '[DEMO] Website Rebuild + Indiranagar Local SEO + WhatsApp Recall',
       '["Website Development","SEO Services","AI & Business Automation"]', 110000, 'INR', 'sent', date('now','+14 days'), 'Includes 30-day post-launch support.'),
      ('50000000-0000-4000-8000-000000000002', ?, '10000000-0000-4000-8000-000000000004',
       '[DEMO] Luxury Property Portal Redesign & Social Retainer',
       '["Website Redesign","Social Media Marketing"]', 3200, 'GBP', 'accepted', date('now','+30 days'), 'Paid & live in production.')`
  ).run(DEFAULT_ORG_ID, DEFAULT_ORG_ID);

  return { inserted };
}

export function clearDemoWorkspace(db: DatabaseSync): { removedLeads: number } {
  const countRow = db
    .prepare("SELECT COUNT(*) as cnt FROM leads WHERE organization_id = ? AND is_demo = 1")
    .get(DEFAULT_ORG_ID) as { cnt: number };
  db.prepare("DELETE FROM leads WHERE organization_id = ? AND is_demo = 1").run(DEFAULT_ORG_ID);
  db.prepare("DELETE FROM outreach_campaigns WHERE organization_id = ? AND name LIKE '[DEMO]%'").run(DEFAULT_ORG_ID);
  db.prepare("DELETE FROM discovery_runs WHERE organization_id = ? AND provider = 'demo_seed'").run(DEFAULT_ORG_ID);
  return { removedLeads: countRow.cnt };
}
