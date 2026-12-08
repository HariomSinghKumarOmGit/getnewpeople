"use client";

import React, { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  PageHeader,
} from "@/components/ui/primitives";
import { formatMoney } from "@/types/agencyos";

interface AnalyticsData {
  totals: {
    totalDiscovered: number;
    researchCompleted: number;
    leadsQualified: number;
    outreachDrafted: number;
    outreachSent: number;
    positiveReplies: number;
    negativeReplies: number;
    optedOutCount: number;
    positiveResponseRate: number;
    negativeResponseRate: number;
    appointmentBookingRate: number;
    appointmentsScheduled: number;
    meetingsCompleted: number;
    noShowRate: number;
    proposalsSent: number;
    dealsWon: number;
    estimatedPipelineUsd: number;
    actualCollectedUsd: number;
    averageDealUsd: number;
  };
  funnel: Array<{ stage: string; count: number }>;
  byIndustry: Array<{ industry: string; leads: number; qualified: number; won: number }>;
  byChannel: Array<{ channel: string; sent: number; positive: number }>;
}

export function AnalyticsClient({ initialData }: { initialData: AnalyticsData }) {
  const [range, setRange] = useState<"today" | "7" | "30" | "90" | "all">("30");
  const [data, setData] = useState<AnalyticsData>(initialData);
  const [loading, setLoading] = useState(false);

  async function switchRange(next: typeof range) {
    setRange(next);
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?range=${next}`);
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  const t = data.totals;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales & Funnel Analytics"
        description="Track discovery, research, outreach response rates, booking conversion, and strictly separated Estimated Pipeline vs Actual Collected Revenue."
        actions={
          <div className="flex items-center gap-1 rounded-lg border border-[#232836] bg-[#12151C] p-1">
            {(
              [
                ["today", "Today"],
                ["7", "7d"],
                ["30", "30d"],
                ["90", "90d"],
                ["all", "All"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => switchRange(k)}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  range === k
                    ? "bg-blue-600/20 text-blue-300"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {/* Revenue Clarity Banner */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent>
            <div className="text-xs text-[#94A3B8]">Actual Collected Revenue</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
              {formatMoney(t.actualCollectedUsd, "USD")}
            </div>
            <div className="mt-1 text-xs text-[#64748B]">
              From {t.dealsWon} won deal(s) · Avg {formatMoney(t.averageDealUsd, "USD")}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="text-xs text-[#94A3B8]">Estimated Open Pipeline</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-blue-400 tabular-nums">
              {formatMoney(t.estimatedPipelineUsd, "USD")}
            </div>
            <div className="mt-1 text-xs text-[#64748B]">
              Projected potential only (not collected)
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="text-xs text-[#94A3B8]">Positive / Negative Reply Rate</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#F3F5F8] tabular-nums">
              {t.positiveResponseRate}% / {t.negativeResponseRate}%
            </div>
            <div className="mt-1 text-xs text-[#64748B]">
              Across {t.outreachSent} sent · {t.optedOutCount} opt-outs
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="text-xs text-[#94A3B8]">Booking &amp; No-Show Rate</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-sky-400 tabular-nums">
              {t.appointmentBookingRate}% / {t.noShowRate}%
            </div>
            <div className="mt-1 text-xs text-[#64748B]">
              {t.appointmentsScheduled} scheduled · {t.meetingsCompleted} completed
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">End-to-End Conversion Funnel</h2>
              <p className="text-xs text-[#94A3B8]">
                {loading ? "Refreshing..." : "Stage-by-stage volume across selected range"}
              </p>
            </div>
            <Badge variant="accent">{t.proposalsSent} proposals sent</Badge>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.funnel} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2431" vertical={false} />
                  <XAxis dataKey="stage" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#64748B", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#12151C",
                      border: "1px solid #2A3042",
                      borderRadius: "8px",
                    }}
                  />
                  <Bar dataKey="count" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Performance by Industry</h2>
              <p className="text-xs text-[#94A3B8]">Leads discovered vs qualified &amp; won</p>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.byIndustry}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 40, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2431" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: "#64748B", fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="industry"
                    width={130}
                    tick={{ fill: "#94A3B8", fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#12151C",
                      border: "1px solid #2A3042",
                      borderRadius: "8px",
                    }}
                  />
                  <Bar dataKey="leads" name="Discovered" fill="#3B82F6" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="qualified" name="Qualified" fill="#10B981" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Conversion by Outreach Channel</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {data.byChannel.length === 0 ? (
            <div className="text-xs text-[#64748B]">No outreach channel volume recorded yet.</div>
          ) : (
            data.byChannel.map((ch) => (
              <div
                key={ch.channel}
                className="rounded-lg border border-[#232836] bg-[#0E1117] p-4 text-xs"
              >
                <div className="font-semibold capitalize text-[#F3F5F8]">{ch.channel}</div>
                <div className="mt-1 font-mono text-lg text-blue-400">
                  {ch.positive} positive / {ch.sent} sent
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
