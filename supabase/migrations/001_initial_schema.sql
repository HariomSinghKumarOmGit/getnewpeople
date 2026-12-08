-- ============================================================================
-- AgencyOS — Normalized PostgreSQL / Supabase Schema (23 Tables + RLS)
-- Covers all 21 required Phase 14 tables + discovery_runs & background_jobs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Organizations
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  primary_market TEXT NOT NULL DEFAULT 'IN',
  default_currency TEXT NOT NULL DEFAULT 'INR',
  default_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  services_offered JSONB NOT NULL DEFAULT '["website_development","website_redesign","social_media_marketing","seo_services","ai_automation","lead_generation"]'::jsonb,
  daily_targets JSONB NOT NULL DEFAULT '{"qualified_prospects":10,"confirmed_consultations":5,"completed_meetings":3}'::jsonb,
  scoring_rules JSONB NOT NULL DEFAULT '{"industry_relevance":15,"service_compatibility":15,"website_opportunity":20,"marketing_opportunity":15,"automation_opportunity":10,"business_activity":10,"verified_contact":10,"engagement":5,"buying_intent":10}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users (maps 1:1 to auth.users in Supabase or standalone workspace users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('owner', 'admin', 'sdr', 'viewer')),
  password_hash TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Discovery Runs
CREATE TABLE IF NOT EXISTS public.discovery_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google_places', 'openstreetmap', 'csv_import', 'opt_in_form', 'demo_seed')),
  country TEXT NOT NULL,
  state TEXT,
  city TEXT NOT NULL,
  industry TEXT NOT NULL,
  keywords TEXT,
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  discovered_count INTEGER NOT NULL DEFAULT 0,
  deduplicated_count INTEGER NOT NULL DEFAULT 0,
  quota_used INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Leads
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  discovery_run_id UUID REFERENCES public.discovery_runs(id) ON DELETE SET NULL,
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
  rating NUMERIC(3,2),
  review_count INTEGER DEFAULT 0,
  business_size TEXT,
  business_status TEXT NOT NULL DEFAULT 'operational',
  source_provider TEXT NOT NULL DEFAULT 'openstreetmap',
  field_sources JSONB NOT NULL DEFAULT '{}'::jsonb,
  consent_status TEXT NOT NULL DEFAULT 'unknown' CHECK (consent_status IN ('unknown', 'permitted_b2b', 'opted_in', 'callback_requested', 'opted_out', 'dnd_blocked')),
  consent_recorded_at TIMESTAMPTZ,
  pipeline_stage TEXT NOT NULL DEFAULT 'Discovered',
  market_currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  estimated_deal_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_org_external_place
  ON public.leads(organization_id, external_place_id)
  WHERE external_place_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_org_domain
  ON public.leads(organization_id, normalized_domain)
  WHERE normalized_domain IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_org_stage_activity
  ON public.leads(organization_id, pipeline_stage, last_activity_at DESC);

-- 5. Lead Contacts
CREATE TABLE IF NOT EXISTS public.lead_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  contact_name TEXT,
  role_title TEXT,
  email TEXT,
  phone TEXT,
  normalized_phone TEXT,
  whatsapp_number TEXT,
  source TEXT NOT NULL DEFAULT 'official_website',
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  dnd_checked BOOLEAN NOT NULL DEFAULT FALSE,
  dnd_status TEXT NOT NULL DEFAULT 'unchecked' CHECK (dnd_status IN ('unchecked', 'clear', 'dnd_registered', 'exempt_opt_in')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_contacts_phone
  ON public.lead_contacts(organization_id, normalized_phone)
  WHERE normalized_phone IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lead_contacts_email
  ON public.lead_contacts(organization_id, email)
  WHERE email IS NOT NULL;

-- 6. Business Research
CREATE TABLE IF NOT EXISTS public.business_research (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  ai_provider TEXT NOT NULL DEFAULT 'local_heuristic',
  ai_model TEXT NOT NULL DEFAULT 'deterministic-v1',
  website_reachable BOOLEAN NOT NULL DEFAULT FALSE,
  http_status INTEGER,
  https_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  load_time_ms INTEGER,
  mobile_viewport BOOLEAN NOT NULL DEFAULT FALSE,
  robots_txt_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  website_quality_summary TEXT NOT NULL,
  social_presence_summary TEXT NOT NULL,
  branding_consistency_summary TEXT NOT NULL,
  business_positioning TEXT NOT NULL,
  verified_findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  assumptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  marketing_opportunities JSONB NOT NULL DEFAULT '[]'::jsonb,
  automation_opportunities JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_services JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Lead Scores
CREATE TABLE IF NOT EXISTS public.lead_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 100),
  business_fit_score INTEGER NOT NULL CHECK (business_fit_score BETWEEN 0 AND 100),
  buying_intent_score INTEGER NOT NULL CHECK (buying_intent_score BETWEEN 0 AND 100),
  priority_tier TEXT NOT NULL CHECK (priority_tier IN ('High priority', 'Potential opportunity', 'Needs further research', 'Low priority')),
  factor_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  explanation TEXT NOT NULL,
  scored_by TEXT NOT NULL DEFAULT 'local_heuristic',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Outreach Campaigns
CREATE TABLE IF NOT EXISTS public.outreach_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_industry TEXT,
  target_market TEXT DEFAULT 'ALL',
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'phone_callback', 'contact_form')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'awaiting_approval', 'active', 'paused', 'completed')),
  requires_manual_approval BOOLEAN NOT NULL DEFAULT TRUE,
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  sequence_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Outreach Messages
CREATE TABLE IF NOT EXISTS public.outreach_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.outreach_campaigns(id) ON DELETE SET NULL,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL DEFAULT 1,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'phone_callback', 'contact_form')),
  subject TEXT,
  body TEXT NOT NULL,
  personalization_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  approval_status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (approval_status IN ('pending_approval', 'approved', 'rejected')),
  delivery_status TEXT NOT NULL DEFAULT 'draft' CHECK (delivery_status IN ('draft', 'queued', 'sent', 'delivered', 'replied', 'positive_reply', 'negative_reply', 'opted_out', 'bounced', 'blocked_suppression', 'failed')),
  provider_message_id TEXT,
  error_message TEXT,
  scheduled_for TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_dedup_step
  ON public.outreach_messages(campaign_id, lead_id, step_number, channel)
  WHERE campaign_id IS NOT NULL;

-- 10. Conversations
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'phone', 'web_form')),
  direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound', 'system')),
  sender_label TEXT NOT NULL,
  subject TEXT,
  message_text TEXT NOT NULL,
  sentiment TEXT NOT NULL DEFAULT 'neutral' CHECK (sentiment IN ('positive', 'neutral', 'negative', 'opt_out', 'callback_requested')),
  requires_action BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Call Sessions
CREATE TABLE IF NOT EXISTS public.call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'ai_simulator' CHECK (provider IN ('exotel', 'twilio', 'human_sdr', 'ai_simulator')),
  direction TEXT NOT NULL DEFAULT 'outbound_callback' CHECK (direction IN ('outbound_callback', 'inbound_callback')),
  consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  disclosure_played BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'in_progress', 'completed', 'declined', 'transferred_to_human', 'failed', 'blocked_no_consent')),
  external_call_sid TEXT,
  duration_seconds INTEGER DEFAULT 0,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Call Transcripts
CREATE TABLE IF NOT EXISTS public.call_transcripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  call_session_id UUID NOT NULL REFERENCES public.call_sessions(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  consent_to_record BOOLEAN NOT NULL DEFAULT TRUE,
  transcript_turns JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_text TEXT NOT NULL,
  retention_days INTEGER NOT NULL DEFAULT 90,
  expires_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Qualifications
CREATE TABLE IF NOT EXISTS public.qualifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  call_session_id UUID REFERENCES public.call_sessions(id) ON DELETE SET NULL,
  business_type TEXT,
  requested_service TEXT,
  has_existing_website BOOLEAN,
  main_requirement TEXT,
  budget_range TEXT,
  budget_currency TEXT DEFAULT 'INR',
  timeline TEXT,
  decision_maker_status TEXT CHECK (decision_maker_status IN ('yes', 'influencer', 'no', 'unknown')),
  interest_level TEXT NOT NULL DEFAULT 'medium' CHECK (interest_level IN ('high', 'medium', 'low', 'declined', 'human_requested')),
  objections JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_meeting_time TEXT,
  next_action TEXT,
  summary TEXT NOT NULL,
  ai_provider TEXT NOT NULL DEFAULT 'local_heuristic',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Calendar Integrations
CREATE TABLE IF NOT EXISTS public.calendar_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'google_calendar' CHECK (provider IN ('google_calendar', 'local_ics')),
  account_email TEXT,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  access_token_encrypted TEXT,
  refresh_token_encrypted TEXT,
  token_expires_at TIMESTAMPTZ,
  working_days JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]'::jsonb,
  working_hours_start TEXT NOT NULL DEFAULT '10:00',
  working_hours_end TEXT NOT NULL DEFAULT '18:00',
  meeting_duration_minutes INTEGER NOT NULL DEFAULT 30,
  buffer_minutes INTEGER NOT NULL DEFAULT 15,
  break_windows JSONB NOT NULL DEFAULT '[{"start":"13:30","end":"14:15"}]'::jsonb,
  min_notice_hours INTEGER NOT NULL DEFAULT 4,
  max_bookings_per_day INTEGER NOT NULL DEFAULT 6,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'disconnected', 'error')),
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Appointments
CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  qualification_id UUID REFERENCES public.qualifications(id) ON DELETE SET NULL,
  prospect_name TEXT NOT NULL,
  prospect_email TEXT,
  prospect_phone TEXT,
  meeting_type TEXT NOT NULL DEFAULT 'Discovery Consultation',
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  prospect_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status TEXT NOT NULL DEFAULT 'awaiting_confirmation' CHECK (status IN ('confirmed', 'awaiting_confirmation', 'completed', 'cancelled', 'no_response', 'reschedule_requested', 'no_show')),
  prospect_agreed BOOLEAN NOT NULL DEFAULT FALSE,
  google_event_id TEXT,
  meeting_link TEXT,
  notes TEXT,
  reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_no_overlap_active
  ON public.appointments(organization_id, start_time)
  WHERE status IN ('confirmed', 'awaiting_confirmation');

-- 16. Sales Pipeline
CREATE TABLE IF NOT EXISTS public.sales_pipeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL UNIQUE REFERENCES public.leads(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  owner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  estimated_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  collected_revenue NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  loss_reason TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Proposals
CREATE TABLE IF NOT EXISTS public.proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  services JSONB NOT NULL DEFAULT '[]'::jsonb,
  amount NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'negotiating', 'accepted', 'declined')),
  valid_until DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. Activities (Unified Timeline)
CREATE TABLE IF NOT EXISTS public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activities_lead_created
  ON public.activities(lead_id, created_at DESC);

-- 19. Suppression List
CREATE TABLE IF NOT EXISTS public.suppression_list (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('all', 'email', 'whatsapp', 'phone')),
  identifier TEXT NOT NULL,
  reason TEXT NOT NULL,
  added_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, channel, identifier)
);

-- 20. Integration Credentials (Encrypted server-side secrets)
CREATE TABLE IF NOT EXISTS public.integration_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'disconnected', 'error', 'configured')),
  encrypted_config TEXT,
  public_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  usage_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, provider)
);

-- 21. Automation Workflows
CREATE TABLE IF NOT EXISTS public.automation_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger_event TEXT NOT NULL,
  action_type TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  run_count INTEGER NOT NULL DEFAULT 0,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. Background Jobs
CREATE TABLE IF NOT EXISTS public.background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 23. Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Row-Level Security (RLS) Baseline Policies
-- ============================================================================
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_research ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outreach_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outreach_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qualifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppression_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.background_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discovery_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function resolving user's organization from Supabase Auth
CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
  SELECT organization_id FROM public.users WHERE id = auth.uid() LIMIT 1;
$$;

CREATE POLICY org_member_leads_policy ON public.leads
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_contacts_policy ON public.lead_contacts
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_research_policy ON public.business_research
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_scores_policy ON public.lead_scores
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_campaigns_policy ON public.outreach_campaigns
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_messages_policy ON public.outreach_messages
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_conversations_policy ON public.conversations
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_calls_policy ON public.call_sessions
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_transcripts_policy ON public.call_transcripts
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_qualifications_policy ON public.qualifications
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_calendar_policy ON public.calendar_integrations
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_appointments_policy ON public.appointments
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_pipeline_policy ON public.sales_pipeline
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_proposals_policy ON public.proposals
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_activities_policy ON public.activities
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_suppression_policy ON public.suppression_list
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_credentials_policy ON public.integration_credentials
  FOR ALL USING (
    organization_id = public.current_user_org_id()
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('owner', 'admin'))
  );

CREATE POLICY org_member_workflows_policy ON public.automation_workflows
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_jobs_policy ON public.background_jobs
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_discovery_policy ON public.discovery_runs
  FOR ALL USING (organization_id = public.current_user_org_id());

CREATE POLICY org_member_audit_policy ON public.audit_logs
  FOR SELECT USING (organization_id = public.current_user_org_id());
