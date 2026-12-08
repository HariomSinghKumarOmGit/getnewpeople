"use client";

import React, { useState } from "react";
import { CheckCircle2, RefreshCw, ShieldBan, Trash2 } from "lucide-react";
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
  AGENCY_SERVICES,
  formatDateTime,
  MARKET_PRESETS,
  type AuditLogRecord,
  type DailyTargets,
  type ScoringWeights,
} from "@/types/agencyos";

interface OrgSettings {
  id: string;
  name: string;
  slug: string;
  primaryMarket: string;
  defaultCurrency: string;
  defaultTimezone: string;
  servicesOffered: string[];
  dailyTargets: DailyTargets;
  scoringRules: ScoringWeights;
}

export function SettingsClient({
  initialOrg,
  initialSuppression,
  initialAuditLogs,
}: {
  initialOrg: OrgSettings;
  initialSuppression: Array<{
    id: string;
    channel: string;
    identifier: string;
    reason: string;
    created_at: string;
  }>;
  initialAuditLogs: AuditLogRecord[];
}) {
  const [org, setOrg] = useState(initialOrg);
  const [suppression, setSuppression] = useState(initialSuppression);
  const [newSupIdentifier, setNewSupIdentifier] = useState("");
  const [newSupReason, setNewSupReason] = useState("Manual do-not-contact");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  function toggleService(id: string) {
    setOrg((prev) => ({
      ...prev,
      servicesOffered: prev.servicesOffered.includes(id)
        ? prev.servicesOffered.filter((s) => s !== id)
        : [...prev.servicesOffered, id],
    }));
  }

  async function saveOrg(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_org",
          name: org.name,
          primaryMarket: org.primaryMarket,
          defaultCurrency: org.defaultCurrency,
          defaultTimezone: org.defaultTimezone,
          servicesOffered: org.servicesOffered,
          dailyTargets: org.dailyTargets,
          scoringRules: org.scoringRules,
        }),
      });
      if (res.ok) {
        setNotice("Agency settings, daily targets, and scoring rules saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function rescoreAll() {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rescore_all" }),
      });
      const data = await res.json();
      setNotice(`Recalculated 0–100 Fit & Intent scores across ${data.rescored} leads.`);
    } finally {
      setSaving(false);
    }
  }

  async function addSuppression(e: React.FormEvent) {
    e.preventDefault();
    if (!newSupIdentifier.trim()) return;
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_suppression",
        suppression: {
          channel: "all",
          identifier: newSupIdentifier,
          reason: newSupReason,
        },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setSuppression(data.suppressionList || []);
      setNewSupIdentifier("");
      setNotice("Added identifier to global suppression list.");
    }
  }

  async function handleDemoAction(action: "clear_demo" | "reseed_demo") {
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setNotice(
        action === "clear_demo"
          ? "Removed all [DEMO] sample leads from workspace."
          : "Restored [DEMO] sample leads across India & international markets."
      );
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agency Settings, Scoring Rules & Compliance"
        description="Configure agency identity, active service offerings, scoring weights, suppression lists, demo data mode, and audit trail."
        actions={
          <>
            <Button variant="secondary" onClick={() => handleDemoAction("reseed_demo")}>
              Restore Demo Records
            </Button>
            <Button variant="danger" onClick={() => handleDemoAction("clear_demo")}>
              <Trash2 className="h-4 w-4" />
              Clear Demo Data
            </Button>
          </>
        }
      />

      {notice ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {notice}
        </div>
      ) : null}

      <form onSubmit={saveOrg} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Agency Profile & Services */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Agency Profile, Markets &amp; Services</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="mb-1 block text-xs text-[#94A3B8]">Agency Name</label>
              <Input
                value={org.name}
                onChange={(e) => setOrg({ ...org, name: e.target.value })}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Primary Market</label>
                <Select
                  value={org.primaryMarket}
                  onChange={(e) => {
                    const preset = MARKET_PRESETS.find((m) => m.code === e.target.value);
                    setOrg({
                      ...org,
                      primaryMarket: e.target.value,
                      defaultCurrency: preset?.currency || org.defaultCurrency,
                      defaultTimezone: preset?.timezone || org.defaultTimezone,
                    });
                  }}
                >
                  {MARKET_PRESETS.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Default Currency</label>
                <Input
                  value={org.defaultCurrency}
                  onChange={(e) => setOrg({ ...org, defaultCurrency: e.target.value })}
                />
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-[#94A3B8]">
                Active Services Offered (Used by Research &amp; Outreach Agents)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {AGENCY_SERVICES.map((svc) => {
                  const checked = org.servicesOffered.includes(svc.id);
                  return (
                    <label
                      key={svc.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                        checked
                          ? "border-blue-500/40 bg-blue-500/10 text-[#F3F5F8]"
                          : "border-[#232836] bg-[#0E1117] text-[#94A3B8]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleService(svc.id)}
                        className="accent-blue-500"
                      />
                      <span>{svc.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-[#94A3B8]">Daily Qualified Goal</label>
                <Input
                  type="number"
                  value={org.dailyTargets.qualified_prospects}
                  onChange={(e) =>
                    setOrg({
                      ...org,
                      dailyTargets: {
                        ...org.dailyTargets,
                        qualified_prospects: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#94A3B8]">Daily Confirmed Goal</label>
                <Input
                  type="number"
                  value={org.dailyTargets.confirmed_consultations}
                  onChange={(e) =>
                    setOrg({
                      ...org,
                      dailyTargets: {
                        ...org.dailyTargets,
                        confirmed_consultations: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#94A3B8]">Daily Completed Goal</label>
                <Input
                  type="number"
                  value={org.dailyTargets.completed_meetings}
                  onChange={(e) =>
                    setOrg({
                      ...org,
                      dailyTargets: {
                        ...org.dailyTargets,
                        completed_meetings: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
            </div>

            <Button type="submit" disabled={saving}>
              <CheckCircle2 className="h-4 w-4" />
              {saving ? "Saving..." : "Save Agency Settings"}
            </Button>
          </CardContent>
        </Card>

        {/* Scoring Weights */}
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Lead Scoring Weights (0–100)</h2>
              <p className="text-xs text-[#94A3B8]">
                Adjust relative factor weights and recalculate scores across all leads
              </p>
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={rescoreAll}>
              <RefreshCw className="h-3.5 w-3.5" />
              Recalculate
            </Button>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(Object.keys(org.scoringRules) as Array<keyof ScoringWeights>).map((key) => (
              <div key={key}>
                <label className="mb-1 block text-xs capitalize text-[#94A3B8]">
                  {key.replace(/_/g, " ")}
                </label>
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={org.scoringRules[key]}
                  onChange={(e) =>
                    setOrg({
                      ...org,
                      scoringRules: {
                        ...org.scoringRules,
                        [key]: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </form>

      {/* Suppression List & Audit Logs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldBan className="h-4 w-4 text-rose-400" />
              <h2 className="text-sm font-semibold">Global Suppression &amp; Opt-Out List</h2>
            </div>
            <Badge variant="rose">{suppression.length} blocked</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={addSuppression} className="flex gap-2">
              <Input
                value={newSupIdentifier}
                onChange={(e) => setNewSupIdentifier(e.target.value)}
                placeholder="Email or +phone to suppress..."
              />
              <Input
                value={newSupReason}
                onChange={(e) => setNewSupReason(e.target.value)}
                placeholder="Reason"
              />
              <Button type="submit" variant="danger">
                Suppress
              </Button>
            </form>
            <div className="divide-y divide-[#232836] rounded-lg border border-[#232836]">
              {suppression.map((s) => (
                <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs">
                  <div>
                    <div className="font-mono text-[#F3F5F8]">{s.identifier}</div>
                    <div className="text-[11px] text-[#64748B]">{s.reason}</div>
                  </div>
                  <Badge variant="rose">{s.channel}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Security &amp; Operations Audit Trail</h2>
          </CardHeader>
          <CardContent className="max-h-80 divide-y divide-[#232836] overflow-y-auto p-0">
            {initialAuditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                No audit events logged yet. Actions across leads, outreach, and settings appear here.
              </div>
            ) : (
              initialAuditLogs.map((log) => (
                <div key={log.id} className="px-5 py-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium text-[#F3F5F8]">{log.action}</span>
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#64748B]">
                    {log.actorEmail || "system"} · {log.entityType} {log.entityId || ""}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
