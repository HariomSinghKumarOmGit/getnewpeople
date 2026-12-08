"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Download,
  ExternalLink,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  PageHeader,
  Select,
} from "@/components/ui/primitives";
import {
  formatMoney,
  PIPELINE_STAGES,
  TARGET_INDUSTRIES,
  type LeadRecord,
} from "@/types/agencyos";

export function LeadsClient({ initialLeads }: { initialLeads: LeadRecord[] }) {
  const [leads, setLeads] = useState<LeadRecord[]>(initialLeads);
  const [search, setSearch] = useState("");
  const [industry, setIndustry] = useState("ALL");
  const [countryCode, setCountryCode] = useState("ALL");
  const [stage, setStage] = useState("ALL");
  const [hideDemo, setHideDemo] = useState(false);
  const [researchingId, setResearchingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return leads.filter((l) => {
      if (hideDemo && l.isDemo) return false;
      if (industry !== "ALL" && l.industry !== industry) return false;
      if (countryCode !== "ALL" && l.countryCode !== countryCode) return false;
      if (stage !== "ALL" && l.pipelineStage !== stage) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          l.businessName,
          l.city,
          l.country,
          l.websiteUrl,
          l.primaryContact?.email,
          l.primaryContact?.phone,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, hideDemo, industry, countryCode, stage, search]);

  async function handleQuickResearch(leadId: string) {
    setResearchingId(leadId);
    setNotice(null);
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [leadId] }),
      });
      if (res.ok) {
        const listRes = await fetch("/api/leads");
        if (listRes.ok) {
          const d = await listRes.json();
          setLeads(d.leads || []);
        }
        setNotice("Completed website inspection, AI research, and score update.");
      }
    } finally {
      setResearchingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Leads"
        description="Searchable multi-market business directory with per-field provenance, consent status, and AI scoring."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={async () => {
                const res = await fetch("/api/leads?format=csv");
                if (!res.ok) return;
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "agencyos-leads-export.csv";
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export CSV
            </Button>
            <Link href="/discovery">
              <Button>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Discover More
              </Button>
            </Link>
          </>
        }
      />

      {/* Filter Bar */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, city, email, phone, website..."
              className="pl-9"
            />
          </div>
          <Select value={industry} onChange={(e) => setIndustry(e.target.value)}>
            <option value="ALL">All Industries</option>
            {TARGET_INDUSTRIES.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </Select>
          <Select value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
            <option value="ALL">All Markets (IN + Global)</option>
            <option value="IN">India (INR)</option>
            <option value="US">United States (USD)</option>
            <option value="GB">United Kingdom (GBP)</option>
            <option value="AE">UAE / Dubai (AED)</option>
            <option value="AU">Australia (AUD)</option>
          </Select>
          <Select value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="ALL">All Pipeline Stages</option>
            {PIPELINE_STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </Select>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#2A3042] bg-[#0E1117] px-3 py-2 text-xs text-[#94A3B8]">
            <input
              type="checkbox"
              checked={hideDemo}
              onChange={(e) => setHideDemo(e.target.checked)}
              className="accent-blue-500"
            />
            Hide [DEMO] rows
          </label>
        </CardContent>
      </Card>

      {notice ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {notice}
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="No leads match current filters"
          description="Discover businesses via Google Places or OpenStreetMap, import a CSV, or clear your search filters."
          action={
            <Link href="/discovery">
              <Button>Run Lead Discovery</Button>
            </Link>
          }
        />
      ) : (
        <Card className="w-full min-w-0 overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-[#232836] bg-[#0E1117] text-xs font-medium text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3">Business &amp; Source</th>
                  <th className="px-4 py-3">Market / Industry</th>
                  <th className="px-4 py-3">Verified Contact</th>
                  <th className="px-4 py-3">Score (Fit / Intent)</th>
                  <th className="px-4 py-3">Stage &amp; Consent</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232836]">
                {filtered.map((lead) => {
                  const score = lead.latestScore?.totalScore ?? 0;
                  const tierColor =
                    score >= 80
                      ? "emerald"
                      : score >= 60
                        ? "accent"
                        : score >= 40
                          ? "amber"
                          : "neutral";
                  return (
                    <tr key={lead.id} className="transition-colors hover:bg-[#171B24]/60">
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/leads/${lead.id}`}
                            className="font-medium text-[#F3F5F8] hover:text-blue-400"
                          >
                            {lead.businessName}
                          </Link>
                          {lead.isDemo ? <Badge variant="amber">Demo</Badge> : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                          <span>Source: {lead.sourceProvider}</span>
                          {lead.websiteUrl ? (
                            <a
                              href={lead.websiteUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                            >
                              {lead.normalizedDomain || "website"}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-amber-400/80">No website listed</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top text-xs">
                        <div className="text-[#F3F5F8]">
                          {lead.city}, {lead.countryCode}
                        </div>
                        <div className="mt-0.5 text-[#64748B]">{lead.industry}</div>
                        <div className="mt-1 font-mono text-[#94A3B8]">
                          Est. {formatMoney(lead.estimatedDealValue, lead.marketCurrency)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top text-xs">
                        <div className="text-[#F3F5F8]">
                          {lead.primaryContact?.email || <span className="text-[#64748B]">No email found</span>}
                        </div>
                        <div className="mt-0.5 font-mono text-[#94A3B8]">
                          {lead.primaryContact?.phone || <span className="text-[#64748B]">No phone</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <Badge variant={tierColor}>
                          <span className="font-mono tabular-nums">{score}/100</span>
                        </Badge>
                        {lead.latestScore ? (
                          <div className="mt-1 text-[11px] text-[#64748B]">
                            Fit {lead.latestScore.businessFitScore} · Intent {lead.latestScore.buyingIntentScore}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="text-xs font-medium text-[#F3F5F8]">
                          {lead.pipelineStage}
                        </div>
                        <div className="mt-1">
                          {lead.consentStatus === "opted_out" || lead.consentStatus === "dnd_blocked" ? (
                            <Badge variant="rose">
                              <ShieldAlert className="h-3 w-3" />
                              {lead.consentStatus}
                            </Badge>
                          ) : (
                            <Badge variant="neutral">{lead.consentStatus}</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right align-top">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleQuickResearch(lead.id)}
                            disabled={researchingId === lead.id}
                          >
                            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                            {researchingId === lead.id ? "Auditing..." : "Audit"}
                          </Button>
                          <Link href={`/leads/${lead.id}`}>
                            <Button size="sm" variant="ghost">
                              Open
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
