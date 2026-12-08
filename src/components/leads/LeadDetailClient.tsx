"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ExternalLink,
  Mail,
  Phone,
  ShieldAlert,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  PageHeader,
  Select,
} from "@/components/ui/primitives";
import {
  formatDateTime,
  formatMoney,
  PIPELINE_STAGES,
  type ActivityRecord,
  type AppointmentRecord,
  type BusinessResearchReport,
  type CallQualificationRecord,
  type ConsentStatus,
  type LeadContact,
  type LeadRecord,
  type LeadScoreRecord,
  type PipelineStage,
} from "@/types/agencyos";

interface LeadDetailProps {
  initialDetail: {
    lead: LeadRecord;
    contacts: LeadContact[];
    researchHistory: BusinessResearchReport[];
    scoreHistory: LeadScoreRecord[];
    activities: ActivityRecord[];
    appointments: AppointmentRecord[];
    qualifications: CallQualificationRecord[];
  };
}

export function LeadDetailClient({ initialDetail }: LeadDetailProps) {
  const [detail, setDetail] = useState(initialDetail);
  const [stage, setStage] = useState<PipelineStage>(initialDetail.lead.pipelineStage);
  const [consent, setConsent] = useState<ConsentStatus>(initialDetail.lead.consentStatus);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { lead, contacts, researchHistory, scoreHistory, activities } = detail;
  const latestResearch = researchHistory[0];
  const latestScore = scoreHistory[0];

  async function refresh() {
    const res = await fetch(`/api/leads/${lead.id}`);
    if (res.ok) setDetail(await res.json());
  }

  async function handleSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pipelineStage: stage,
          consentStatus: consent,
          note: note.trim() || undefined,
        }),
      });
      setNote("");
      setFeedback("Saved stage, consent status, and timeline activity.");
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleRunAudit() {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [lead.id] }),
      });
      if (res.ok) {
        setFeedback("Website inspection, AI opportunities, and score refreshed.");
        await refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Link href="/leads">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Back to All Leads
          </Button>
        </Link>
      </div>

      <PageHeader
        title={lead.businessName}
        description={`${lead.industry} · ${lead.city}${lead.state ? `, ${lead.state}` : ""}, ${lead.country} · Est. ${formatMoney(lead.estimatedDealValue, lead.marketCurrency)}`}
        actions={
          <>
            <Button onClick={handleRunAudit} disabled={loading}>
              <Bot className="h-4 w-4" aria-hidden="true" />
              {loading ? "Running..." : "Inspect Website & Score"}
            </Button>
            <Link href="/outreach">
              <Button variant="secondary">Draft Outreach</Button>
            </Link>
            <Link href="/qualification">
              <Button variant="secondary">Qualify / Call</Button>
            </Link>
          </>
        }
      />

      {feedback ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {feedback}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Provenance & Controls */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Contact &amp; Field Provenance</h2>
              <Badge variant="neutral">{lead.sourceProvider}</Badge>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <span className="text-[#64748B]">Website:</span>{" "}
                {lead.websiteUrl ? (
                  <a
                    href={lead.websiteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                  >
                    {lead.websiteUrl}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-amber-400">Not listed</span>
                )}
              </div>
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="space-y-1.5 rounded-lg border border-[#232836] bg-[#0E1117] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#F3F5F8]">
                      {c.contactName || "Primary Contact"}
                    </span>
                    <Badge variant="neutral">src: {c.source}</Badge>
                  </div>
                  <div className="flex items-center gap-2 text-[#94A3B8]">
                    <Mail className="h-3.5 w-3.5 text-[#64748B]" />
                    <span>{c.email || "No public email extracted"}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[#94A3B8]">
                    <Phone className="h-3.5 w-3.5 text-[#64748B]" />
                    <span>{c.phone || "No public phone extracted"}</span>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {lead.instagramUrl ? <Badge variant="accent">Instagram</Badge> : null}
                {lead.facebookUrl ? <Badge variant="accent">Facebook</Badge> : null}
                {lead.linkedinUrl ? <Badge variant="accent">LinkedIn</Badge> : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Stage, Consent &amp; Note</h2>
              {consent === "opted_out" || consent === "dnd_blocked" ? (
                <Badge variant="rose">
                  <ShieldAlert className="h-3 w-3" /> Suppressed
                </Badge>
              ) : (
                <Badge variant="emerald">Active</Badge>
              )}
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveMeta} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Pipeline Stage</label>
                  <Select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as PipelineStage)}
                  >
                    {PIPELINE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">
                    Consent / Compliance Status
                  </label>
                  <Select
                    value={consent}
                    onChange={(e) => setConsent(e.target.value as ConsentStatus)}
                  >
                    <option value="unknown">unknown</option>
                    <option value="permitted_b2b">permitted_b2b</option>
                    <option value="opted_in">opted_in</option>
                    <option value="callback_requested">callback_requested</option>
                    <option value="opted_out">opted_out (Suppress)</option>
                    <option value="dnd_blocked">dnd_blocked (TRAI DND)</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Add Sales Note</label>
                  <Input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Call outcome, stakeholder note..."
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  <CheckCircle2 className="h-4 w-4" />
                  Save Changes
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Center + Right: Research, Score & Activity Timeline */}
        <div className="space-y-6 lg:col-span-2">
          {latestScore ? (
            <Card>
              <CardHeader>
                <div>
                  <h2 className="text-sm font-semibold">
                    Intelligent Score: {latestScore.totalScore}/100 ({latestScore.priorityTier})
                  </h2>
                  <p className="text-xs text-[#94A3B8]">{latestScore.explanation}</p>
                </div>
                <Badge variant={latestScore.totalScore >= 80 ? "emerald" : "accent"}>
                  Fit {latestScore.businessFitScore} · Intent {latestScore.buyingIntentScore}
                </Badge>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {Object.entries(latestScore.factorBreakdown).map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-xs">
                    <div className="flex items-center justify-between font-medium">
                      <span className="capitalize text-[#F3F5F8]">{k.replace(/_/g, " ")}</span>
                      <span className="font-mono text-blue-400">
                        {v.points}/{v.max}
                      </span>
                    </div>
                    <p className="mt-1 text-[#64748B]">{v.reason}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {latestResearch ? (
            <Card>
              <CardHeader>
                <div>
                  <h2 className="text-sm font-semibold">AI Business Research Report</h2>
                  <p className="text-xs text-[#94A3B8]">
                    Verified technical inspection separated from inferred opportunities
                  </p>
                </div>
                <Badge variant="accent">
                  {latestResearch.aiProvider} ({latestResearch.aiModel})
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#232836] bg-[#0E1117] p-3">
                    <div className="font-semibold text-[#F3F5F8]">Website Quality</div>
                    <p className="mt-1 text-[#94A3B8]">{latestResearch.websiteQualitySummary}</p>
                  </div>
                  <div className="rounded-lg border border-[#232836] bg-[#0E1117] p-3">
                    <div className="font-semibold text-[#F3F5F8]">Social Presence</div>
                    <p className="mt-1 text-[#94A3B8]">{latestResearch.socialPresenceSummary}</p>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-semibold text-emerald-300">Verified Findings</div>
                  <ul className="list-disc space-y-1 pl-4 text-[#94A3B8]">
                    {latestResearch.verifiedFindings.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>

                {latestResearch.assumptions.length > 0 ? (
                  <div>
                    <div className="mb-1.5 font-semibold text-amber-300">
                      Assumptions (Verify on Call)
                    </div>
                    <ul className="list-disc space-y-1 pl-4 text-[#94A3B8]">
                      {latestResearch.assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  {latestResearch.recommendedServices.map((svc) => (
                    <Badge key={svc} variant="sky">
                      {svc}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Complete Activity Timeline</h2>
              <span className="text-xs text-[#64748B]">{activities.length} events</span>
            </CardHeader>
            <CardContent className="divide-y divide-[#232836] p-0">
              {activities.map((act) => (
                <div key={act.id} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#F3F5F8]">{act.title}</span>
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {formatDateTime(act.createdAt)}
                    </span>
                  </div>
                  {act.description ? (
                    <p className="mt-1 text-[#94A3B8]">{act.description}</p>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
