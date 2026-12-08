"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { FileText, Plus, Search } from "lucide-react";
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
  formatMoney,
  PIPELINE_STAGES,
  type LeadRecord,
  type PipelineStage,
  type ProposalRecord,
} from "@/types/agencyos";

export function PipelineClient({
  initialLeads,
  initialProposals,
}: {
  initialLeads: LeadRecord[];
  initialProposals: ProposalRecord[];
}) {
  const [leads, setLeads] = useState(initialLeads);
  const [proposals, setProposals] = useState(initialProposals);
  const [search, setSearch] = useState("");
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);

  // Proposal form
  const [propLeadId, setPropLeadId] = useState(initialLeads[0]?.id || "");
  const [propTitle, setPropTitle] = useState("");
  const [propAmount, setPropAmount] = useState("75000");
  const [propCurrency, setPropCurrency] = useState("INR");
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    if (!search.trim()) return leads;
    const q = search.trim().toLowerCase();
    return leads.filter((l) =>
      [
        l.businessName,
        l.city,
        l.country,
        l.websiteUrl,
        l.primaryContact?.email,
        l.primaryContact?.phone,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [leads, search]);

  async function refreshAll() {
    const [lRes, pRes] = await Promise.all([fetch("/api/leads"), fetch("/api/proposals")]);
    if (lRes.ok) {
      const ld = await lRes.json();
      setLeads(ld.leads || []);
    }
    if (pRes.ok) {
      const pd = await pRes.json();
      setProposals(pd.proposals || []);
    }
  }

  async function moveStage(leadId: string, stage: PipelineStage) {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, pipelineStage: stage } : l))
    );
    await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pipelineStage: stage }),
    });
    await refreshAll();
  }

  async function handleCreateProposal(e: React.FormEvent) {
    e.preventDefault();
    if (!propLeadId || !propTitle.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: propLeadId,
          title: propTitle,
          services: ["Website Development", "Social Media Marketing"],
          amount: Number(propAmount || 50000),
          currency: propCurrency,
        }),
      });
      if (res.ok) {
        setPropTitle("");
        await refreshAll();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleProposalStatus(proposalId: string, status: "accepted" | "declined") {
    await fetch("/api/proposals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposalId, status }),
    });
    await refreshAll();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Pipeline & Proposals (16 Stages)"
        description="Drag and drop cards across stages (or use stage controls), search across contacts/domains, and track proposals to Won/Lost."
        actions={
          <div className="relative w-72">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search business, email, phone, site..."
              className="pl-9"
            />
          </div>
        }
      />

      {/* 16-stage horizontal Kanban */}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {PIPELINE_STAGES.map((stage) => {
          const cards = filtered.filter((l) => l.pipelineStage === stage);
          return (
            <div
              key={stage}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggingLeadId) {
                  moveStage(draggingLeadId, stage);
                  setDraggingLeadId(null);
                }
              }}
              className="flex min-w-[250px] max-w-[250px] flex-col rounded-xl border border-[#232836] bg-[#10131A]"
            >
              <div className="flex items-center justify-between border-b border-[#232836] px-3 py-2.5">
                <span className="truncate text-xs font-semibold text-[#F3F5F8]">{stage}</span>
                <Badge variant="neutral">{cards.length}</Badge>
              </div>
              <div className="min-h-[180px] space-y-2 p-2.5">
                {cards.map((lead) => (
                  <div
                    key={lead.id}
                    draggable
                    onDragStart={() => setDraggingLeadId(lead.id)}
                    className="cursor-grab space-y-2 rounded-lg border border-[#232836] bg-[#161A24] p-3 text-xs transition-colors hover:border-blue-500/40 active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/leads/${lead.id}`}
                        className="font-medium text-[#F3F5F8] hover:text-blue-400"
                      >
                        {lead.businessName}
                      </Link>
                      <span className="font-mono text-[11px] text-emerald-400">
                        {lead.latestScore?.totalScore ?? 0}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {lead.city}, {lead.countryCode} ·{" "}
                      <span className="font-mono text-[#94A3B8]">
                        {formatMoney(lead.estimatedDealValue, lead.marketCurrency)}
                      </span>
                    </div>
                    <Select
                      value={lead.pipelineStage}
                      onChange={(e) => moveStage(lead.id, e.target.value as PipelineStage)}
                      className="min-h-[30px] px-2 py-1 text-[11px]"
                      aria-label={`Change stage for ${lead.businessName}`}
                    >
                      {PIPELINE_STAGES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Proposals Section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Create Sales Proposal</h2>
            <FileText className="h-4 w-4 text-blue-400" />
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateProposal} className="space-y-3">
              <Select value={propLeadId} onChange={(e) => setPropLeadId(e.target.value)}>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.businessName}
                  </option>
                ))}
              </Select>
              <Input
                value={propTitle}
                onChange={(e) => setPropTitle(e.target.value)}
                placeholder="Proposal title (e.g., Website Redesign + Reels)"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  value={propAmount}
                  onChange={(e) => setPropAmount(e.target.value)}
                  required
                />
                <Select
                  value={propCurrency}
                  onChange={(e) => setPropCurrency(e.target.value)}
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="AED">AED</option>
                  <option value="AUD">AUD (A$)</option>
                </Select>
              </div>
              <Button type="submit" className="w-full" disabled={saving}>
                <Plus className="h-4 w-4" />
                Send Proposal
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <h2 className="text-sm font-semibold">Active &amp; Closed Proposals</h2>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {proposals.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div>
                  <div className="font-medium text-[#F3F5F8]">{p.title}</div>
                  <div className="mt-0.5 text-[#64748B]">
                    {p.businessName} ·{" "}
                    <span className="font-mono text-emerald-300">
                      {formatMoney(p.amount, p.currency)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      p.status === "accepted"
                        ? "emerald"
                        : p.status === "declined"
                          ? "rose"
                          : "amber"
                    }
                  >
                    {p.status}
                  </Badge>
                  {p.status === "sent" || p.status === "negotiating" ? (
                    <>
                      <Button
                        size="sm"
                        variant="emerald"
                        onClick={() => handleProposalStatus(p.id, "accepted")}
                      >
                        Mark Won
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => handleProposalStatus(p.id, "declined")}
                      >
                        Declined
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
