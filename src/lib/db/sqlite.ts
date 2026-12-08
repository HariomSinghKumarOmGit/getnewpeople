import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const SQLITE_SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  primary_market TEXT NOT NULL DEFAULT 'IN',
  default_currency TEXT NOT NULL DEFAULT 'INR',
  default_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  services_offered TEXT NOT NULL DEFAULT '["website_development","website_redesign","social_media_marketing","seo_services","ai_automation","lead_generation"]',
  daily_targets TEXT NOT NULL DEFAULT '{"qualified_prospects":10,"confirmed_consultations":5,"completed_meetings":3}',
  scoring_rules TEXT NOT NULL DEFAULT '{"industry_relevance":15,"service_compatibility":15,"website_opportunity":20,"marketing_opportunity":15,"automation_opportunity":10,"business_activity":10,"verified_contact":10,"engagement":5,"buying_intent":10}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('owner', 'admin', 'sdr', 'viewer')),
  password_hash TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS discovery_runs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  country TEXT NOT NULL,
  state TEXT,
  city TEXT NOT NULL,
  industry TEXT NOT NULL,
  keywords TEXT,
  filters TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'completed',
  discovered_count INTEGER NOT NULL DEFAULT 0,
  deduplicated_count INTEGER NOT NULL DEFAULT 0,
  quota_used INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  discovery_run_id TEXT REFERENCES discovery_runs(id) ON DELETE SET NULL,
  external_place_id TEXT,
  business_name TEXT NOT NULL,
  industry TEXT NOT NULL,
  category TEXT,
  country TEXT NOT NULL DEFAULT 'India',
  country_code TEXT NOT NULL DEFAULT 'IN',
  state TEXT,
  city TEXT NOT NULL,
  address TEXT,
  normalized_domain TEXT,
  website_url TEXT,
  google_maps_url TEXT,
  instagram_url TEXT,
  facebook_url TEXT,
  linkedin_url TEXT,
  rating REAL,
  review_count INTEGER NOT NULL DEFAULT 0,
  business_size TEXT,
  business_status TEXT NOT NULL DEFAULT 'operational',
  source_provider TEXT NOT NULL DEFAULT 'openstreetmap',
  field_sources TEXT NOT NULL DEFAULT '{}',
  consent_status TEXT NOT NULL DEFAULT 'unknown' CHECK (consent_status IN ('unknown', 'permitted_b2b', 'opted_in', 'callback_requested', 'opted_out', 'dnd_blocked')),
  consent_recorded_at TEXT,
  pipeline_stage TEXT NOT NULL DEFAULT 'Discovered',
  market_currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  estimated_deal_value REAL NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  last_activity_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_org_external_place
  ON leads(organization_id, external_place_id)
  WHERE external_place_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_org_domain
  ON leads(organization_id, normalized_domain)
  WHERE normalized_domain IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_org_stage_activity
  ON leads(organization_id, pipeline_stage, last_activity_at DESC);

CREATE TABLE IF NOT EXISTS lead_contacts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  contact_name TEXT,
  role_title TEXT,
  email TEXT,
  phone TEXT,
  normalized_phone TEXT,
  whatsapp_number TEXT,
  source TEXT NOT NULL DEFAULT 'official_website',
  is_primary INTEGER NOT NULL DEFAULT 1,
  is_verified INTEGER NOT NULL DEFAULT 0,
  dnd_checked INTEGER NOT NULL DEFAULT 0,
  dnd_status TEXT NOT NULL DEFAULT 'unchecked' CHECK (dnd_status IN ('unchecked', 'clear', 'dnd_registered', 'exempt_opt_in')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_lead_contacts_phone
  ON lead_contacts(organization_id, normalized_phone)
  WHERE normalized_phone IS NOT NULL;

CREATE TABLE IF NOT EXISTS business_research (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  ai_provider TEXT NOT NULL DEFAULT 'local_heuristic',
  ai_model TEXT NOT NULL DEFAULT 'deterministic-v1',
  website_reachable INTEGER NOT NULL DEFAULT 0,
  http_status INTEGER,
  https_enabled INTEGER NOT NULL DEFAULT 0,
  load_time_ms INTEGER,
  mobile_viewport INTEGER NOT NULL DEFAULT 0,
  robots_txt_allowed INTEGER NOT NULL DEFAULT 1,
  website_quality_summary TEXT NOT NULL,
  social_presence_summary TEXT NOT NULL,
  branding_consistency_summary TEXT NOT NULL,
  business_positioning TEXT NOT NULL,
  verified_findings TEXT NOT NULL DEFAULT '[]',
  assumptions TEXT NOT NULL DEFAULT '[]',
  marketing_opportunities TEXT NOT NULL DEFAULT '[]',
  automation_opportunities TEXT NOT NULL DEFAULT '[]',
  recommended_services TEXT NOT NULL DEFAULT '[]',
  raw_report TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lead_scores (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 100),
  business_fit_score INTEGER NOT NULL CHECK (business_fit_score BETWEEN 0 AND 100),
  buying_intent_score INTEGER NOT NULL CHECK (buying_intent_score BETWEEN 0 AND 100),
  priority_tier TEXT NOT NULL CHECK (priority_tier IN ('High priority', 'Potential opportunity', 'Needs further research', 'Low priority')),
  factor_breakdown TEXT NOT NULL DEFAULT '{}',
  explanation TEXT NOT NULL,
  scored_by TEXT NOT NULL DEFAULT 'local_heuristic',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS outreach_campaigns (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_industry TEXT,
  target_market TEXT DEFAULT 'ALL',
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'phone_callback', 'contact_form')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'awaiting_approval', 'active', 'paused', 'completed')),
  requires_manual_approval INTEGER NOT NULL DEFAULT 1,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TEXT,
  sequence_steps TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS outreach_messages (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  campaign_id TEXT REFERENCES outreach_campaigns(id) ON DELETE SET NULL,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL DEFAULT 1,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'phone_callback', 'contact_form')),
  subject TEXT,
  body TEXT NOT NULL,
  personalization_evidence TEXT NOT NULL DEFAULT '[]',
  approval_status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (approval_status IN ('pending_approval', 'approved', 'rejected')),
  delivery_status TEXT NOT NULL DEFAULT 'draft',
  provider_message_id TEXT,
  error_message TEXT,
  scheduled_for TEXT,
  sent_at TEXT,
  replied_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_dedup_step
  ON outreach_messages(campaign_id, lead_id, step_number, channel)
  WHERE campaign_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'phone', 'web_form')),
  direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound', 'system')),
  sender_label TEXT NOT NULL,
  subject TEXT,
  message_text TEXT NOT NULL,
  sentiment TEXT NOT NULL DEFAULT 'neutral' CHECK (sentiment IN ('positive', 'neutral', 'negative', 'opt_out', 'callback_requested')),
  requires_action INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS call_sessions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'ai_simulator',
  direction TEXT NOT NULL DEFAULT 'outbound_callback',
  consent_verified INTEGER NOT NULL DEFAULT 0,
  disclosure_played INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  external_call_sid TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  ended_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS call_transcripts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  call_session_id TEXT NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  consent_to_record INTEGER NOT NULL DEFAULT 1,
  transcript_turns TEXT NOT NULL DEFAULT '[]',
  raw_text TEXT NOT NULL,
  retention_days INTEGER NOT NULL DEFAULT 90,
  expires_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS qualifications (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  call_session_id TEXT REFERENCES call_sessions(id) ON DELETE SET NULL,
  business_type TEXT,
  requested_service TEXT,
  has_existing_website INTEGER,
  main_requirement TEXT,
  budget_range TEXT,
  budget_currency TEXT DEFAULT 'INR',
  timeline TEXT,
  decision_maker_status TEXT,
  interest_level TEXT NOT NULL DEFAULT 'medium',
  objections TEXT NOT NULL DEFAULT '[]',
  preferred_meeting_time TEXT,
  next_action TEXT,
  summary TEXT NOT NULL,
  ai_provider TEXT NOT NULL DEFAULT 'local_heuristic',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS calendar_integrations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'local_ics',
  account_email TEXT,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  access_token_encrypted TEXT,
  refresh_token_encrypted TEXT,
  token_expires_at TEXT,
  working_days TEXT NOT NULL DEFAULT '[1,2,3,4,5,6]',
  working_hours_start TEXT NOT NULL DEFAULT '10:00',
  working_hours_end TEXT NOT NULL DEFAULT '18:00',
  meeting_duration_minutes INTEGER NOT NULL DEFAULT 30,
  buffer_minutes INTEGER NOT NULL DEFAULT 15,
  break_windows TEXT NOT NULL DEFAULT '[{"start":"13:30","end":"14:15"}]',
  min_notice_hours INTEGER NOT NULL DEFAULT 4,
  max_bookings_per_day INTEGER NOT NULL DEFAULT 6,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status TEXT NOT NULL DEFAULT 'disconnected',
  last_synced_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  qualification_id TEXT REFERENCES qualifications(id) ON DELETE SET NULL,
  prospect_name TEXT NOT NULL,
  prospect_email TEXT,
  prospect_phone TEXT,
  meeting_type TEXT NOT NULL DEFAULT 'Discovery Consultation',
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  prospect_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status TEXT NOT NULL DEFAULT 'awaiting_confirmation',
  prospect_agreed INTEGER NOT NULL DEFAULT 0,
  google_event_id TEXT,
  meeting_link TEXT,
  notes TEXT,
  reminder_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_no_overlap_active
  ON appointments(organization_id, start_time)
  WHERE status IN ('confirmed', 'awaiting_confirmation');

CREATE TABLE IF NOT EXISTS sales_pipeline (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL UNIQUE REFERENCES leads(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  estimated_value REAL NOT NULL DEFAULT 0,
  collected_revenue REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  loss_reason TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  services TEXT NOT NULL DEFAULT '[]',
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'draft',
  valid_until TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_activities_lead_created
  ON activities(lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS suppression_list (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('all', 'email', 'whatsapp', 'phone')),
  identifier TEXT NOT NULL,
  reason TEXT NOT NULL,
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (organization_id, channel, identifier)
);

CREATE TABLE IF NOT EXISTS integration_credentials (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected',
  encrypted_config TEXT,
  public_metadata TEXT NOT NULL DEFAULT '{}',
  usage_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (organization_id, provider)
);

CREATE TABLE IF NOT EXISTS automation_workflows (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger_event TEXT NOT NULL,
  action_type TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}',
  is_enabled INTEGER NOT NULL DEFAULT 1,
  run_count INTEGER NOT NULL DEFAULT 0,
  last_run_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS background_jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  scheduled_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

let singletonDb: DatabaseSync | null = null;
let singletonDbPath: string | null = null;

export function resolveSqliteDbPath(): string {
  const custom = process.env.AGENCYOS_DB_PATH;
  if (custom) return custom;
  const dataDir = process.env.AGENCYOS_DATA_DIR
    ? path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.AGENCYOS_DATA_DIR)
    : path.join(/*turbopackIgnore: true*/ process.cwd(), "data");
  return path.join(dataDir, "agencyos.db");
}

export function initDatabaseAt(dbPath: string): DatabaseSync {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath, { enableForeignKeys: true });
  db.exec(SQLITE_SCHEMA);
  return db;
}

export function getSqliteDb(): DatabaseSync {
  const targetPath = resolveSqliteDbPath();
  if (!singletonDb || singletonDbPath !== targetPath) {
    singletonDb = initDatabaseAt(targetPath);
    singletonDbPath = targetPath;
  }
  return singletonDb;
}

export function closeSqliteDb(): void {
  if (singletonDb) {
    singletonDb.close();
    singletonDb = null;
    singletonDbPath = null;
  }
}
