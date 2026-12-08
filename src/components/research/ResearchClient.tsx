"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  Cpu,
  Gauge,
  Globe,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  PageHeader,
  Select,
} from "@/components/ui/primitives";
import type { AIProviderType, LeadRecord } from "@/types/agencyos";

export function ResearchClient({
  initialLeads,
  ollamaReachable,
  ollamaModels,
}: {
  initialLeads: LeadRecord[];
  ollamaReachable: boolean;
  ollamaModels: string[];
}) {
  const [leads, setLeads] = useState<LeadRecord[]>(initialLeads);
  const [selectedLeadId, setSelectedLeadId] = useState<string>(initialLeads[0]?.id || "");
  const [provider, setProvider] = useState<AIProviderType>("local_heuristic");
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedLead = leads.find((l) => l.id === selectedLeadId) || leads[0];

  async function refreshLeads() {
    const res = await fetch("/api/leads");
    if (res.ok) {
      const data = await res.json();
      setLeads(data.leads || []);
    }
  }

  async function runAudit(ids: string[]) {
    if (!ids.length) return;
    setRunning(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: ids, provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || "Research failed.");
        return;
      }
      const first = data.results?.[0];
      const fallbackNote = first?.fallbackReason ? ` (${first.fallbackReason})` : "";
      setFeedback(
        `Completed research for ${data.results?.length || 1} lead(s) via ${first?.usedProvider || provider}${fallbackNote}.`
      );
      await refreshLeads();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Business Research & Scoring"
        description="Inspects official websites (honoring robots.txt), verifies technical evidence separately from assumptions, and calculates configurable 0–100 Fit + Intent scores."
        actions={
          <Button
            onClick={() => runAudit(leads.slice(0, 5).map((l) => l.id))}
            variant="secondary"
            disabled={running || leads.length === 0}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Batch Audit Top 5
          </Button>
        }
      />

      {/* AI Engine Bar */}
      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
              <Cpu className="h-4 w-4 text-blue-400" />
              AI Decision Engine:
            </div>
            <div className="w-64">
              <Select
                value={provider}
                onChange={(e) => setProvider(e.target.value as AIProviderType)}
              >
                <option value="local_heuristic">
                  Local Heuristic Engine (Free, Offline)
                </option>
                <option value="ollama">
                  Ollama Local LLM ({ollamaReachable ? `${ollamaModels.length} model(s)` : "Not running"})
                </option>
                <option value="gemini">Google Gemini API (gemini-4-hydrogen)</option>
                <option value="openai">OpenAI API (Optional)</option>
              </Select>
            </div>
            {ollamaReachable ? (
              <Badge variant="emerald">Ollama online: {ollamaModels[0] || "ready"}</Badge>
            ) : (
              <Badge variant="neutral">Local engine ready (0 API cost)</Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={() => selectedLead && runAudit([selectedLead.id])}
              disabled={running || !selectedLead}
            >
              <Bot className="h-4 w-4" aria-hidden="true" />
              {running ? "Analyzing..." : "Research Selected Business"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {feedback ? (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-200">
          {feedback}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Lead Selector List */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <h2 className="text-sm font-semibold">Prospect Queue</h2>
            <span className="text-xs text-[#64748B]">{leads.length} leads</span>
          </CardHeader>
          <CardContent className="max-h-[640px] divide-y divide-[#232836] overflow-y-auto p-0">
            {leads.map((l) => {
              const active = l.id === selectedLead?.id;
              const score = l.latestScore?.totalScore ?? 0;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setSelectedLeadId(l.id)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left transition-colors ${
                    active ? "bg-blue-600/15" : "hover:bg-[#171B24]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[#F3F5F8]">
                      {l.businessName}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#64748B]">
                      {l.city}, {l.countryCode} · {l.latestResearch ? "Researched" : "Pending"}
                    </div>
                  </div>
                  <Badge variant={score >= 80 ? "emerald" : score >= 60 ? "accent" : "neutral"}>
                    <span className="font-mono">{score}</span>
                  </Badge>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Detailed Research Report */}
        <div className="space-y-6 lg:col-span-2">
          {selectedLead ? (
            <>
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold">{selectedLead.businessName}</h2>
                      <Badge variant="neutral">{selectedLead.industry}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-[#94A3B8]">
                      {selectedLead.websiteUrl || "No website URL"} · {selectedLead.city}, {selectedLead.country}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link href={`/leads/${selectedLead.id}`}>
                      <Button variant="secondary" size="sm">
                        Full Profile
                      </Button>
                    </Link>
                    <Link href="/outreach">
                      <Button size="sm">
                        <Sparkles className="h-3.5 w-3.5" />
                        Draft Outreach
                      </Button>
                    </Link>
                  </div>
                </CardHeader>

                {selectedLead.latestResearch ? (
                  <CardContent className="space-y-5 text-xs">
                    {/* Telemetry Badges */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-lg border border-[#232836] bg-[#0E1117] p-3">
                        <div className="text-[#64748B]">Reachable</div>
                        <div className="mt-1 font-mono font-semibold text-[#F3F5F8]">
                          {selectedLead.latestResearch.websiteReachable
                            ? `HTTP ${selectedLead.latestResearch.httpStatus || 200}`
                            : "Unreachable"}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#232836] bg-[#0E1117] p-3">
                        <div className="text-[#64748B]">HTTPS / TLS</div>
                        <div className="mt-1 font-mono font-semibold text-[#F3F5F8]">
                          {selectedLead.latestResearch.httpsEnabled ? "Enabled" : "Missing"}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#232836] bg-[#0E1117] p-3">
                        <div className="text-[#64748B]">Mobile Viewport</div>
                        <div className="mt-1 font-mono font-semibold text-[#F3F5F8]">
                          {selectedLead.latestResearch.mobileViewport ? "Detected" : "Missing"}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#232836] bg-[#0E1117] p-3">
                        <div className="text-[#64748B]">Load Time</div>
                        <div className="mt-1 font-mono font-semibold text-[#F3F5F8]">
                          {selectedLead.latestResearch.loadTimeMs
                            ? `${selectedLead.latestResearch.loadTimeMs} ms`
                            : "N/A"}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1 rounded-lg border border-[#232836] bg-[#0E1117] p-3.5">
                        <div className="flex items-center gap-1.5 font-semibold text-[#F3F5F8]">
                          <Globe className="h-3.5 w-3.5 text-blue-400" />
                          Website Usability &amp; Speed
                        </div>
                        <p className="text-[#94A3B8]">
                          {selectedLead.latestResearch.websiteQualitySummary}
                        </p>
                      </div>
                      <div className="space-y-1 rounded-lg border border-[#232836] bg-[#0E1117] p-3.5">
                        <div className="flex items-center gap-1.5 font-semibold text-[#F3F5F8]">
                          <Gauge className="h-3.5 w-3.5 text-sky-400" />
                          Social &amp; Branding Presence
                        </div>
                        <p className="text-[#94A3B8]">
                          {selectedLead.latestResearch.socialPresenceSummary}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                        <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-300">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verified Technical Findings
                        </div>
                        <ul className="list-disc space-y-1 pl-4 text-[#94A3B8]">
                          {selectedLead.latestResearch.verifiedFindings.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3.5">
                        <div className="mb-2 font-semibold text-amber-300">
                          Assumptions (Not Verified Defects)
                        </div>
                        <ul className="list-disc space-y-1 pl-4 text-[#94A3B8]">
                          {selectedLead.latestResearch.assumptions.length ? (
                            selectedLead.latestResearch.assumptions.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))
                          ) : (
                            <li>No unverified assumptions flagged.</li>
                          )}
                        </ul>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <div className="mb-1.5 font-semibold text-[#F3F5F8]">
                          Marketing Opportunities
                        </div>
                        <ul className="list-disc space-y-1 pl-4 text-[#94A3B8]">
                          {selectedLead.latestResearch.marketingOpportunities.map((o, i) => (
                            <li key={i}>{o}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="mb-1.5 font-semibold text-[#F3F5F8]">
                          Workflow Automation Opportunities
                        </div>
                        <ul className="list-disc space-y-1 pl-4 text-[#94A3B8]">
                          {selectedLead.latestResearch.automationOpportunities.map((o, i) => (
                            <li key={i}>{o}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-[#64748B]">Recommended pitch:</span>
                      {selectedLead.latestResearch.recommendedServices.map((s) => (
                        <Badge key={s} variant="accent">
                          <CheckCircle2 className="h-3 w-3" />
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                ) : (
                  <CardContent className="text-xs text-[#94A3B8]">
                    This lead has not been audited yet. Click &ldquo;Research Selected Business&rdquo; to inspect its website and score its opportunity.
                  </CardContent>
                )}
              </Card>

              {selectedLead.latestScore ? (
                <Card>
                  <CardHeader>
                    <div>
                      <h3 className="text-sm font-semibold">
                        Lead Score Breakdown: {selectedLead.latestScore.totalScore}/100
                      </h3>
                      <p className="text-xs text-[#94A3B8]">
                        {selectedLead.latestScore.explanation}
                      </p>
                    </div>
                    <Badge
                      variant={
                        selectedLead.latestScore.totalScore >= 80
                          ? "emerald"
                          : selectedLead.latestScore.totalScore >= 60
                            ? "accent"
                            : "amber"
                      }
                    >
                      {selectedLead.latestScore.priorityTier}
                    </Badge>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {Object.entries(selectedLead.latestScore.factorBreakdown).map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between font-medium">
                          <span className="capitalize text-[#F3F5F8]">
                            {k.replace(/_/g, " ")}
                          </span>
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
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
