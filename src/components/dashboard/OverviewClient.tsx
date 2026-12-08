"use client";

import React from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bot,
  CalendarCheck,
  Compass,
  Globe2,
  PhoneCall,
  Send,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  PageHeader,
} from "@/components/ui/primitives";
import { formatDateTime, formatMoney, type AppointmentRecord, type LeadRecord } from "@/types/agencyos";

interface OverviewProps {
  analytics: {
    dailyTargets: {
      qualified_prospects: number;
      confirmed_consultations: number;
      completed_meetings: number;
    };
    todayProgress: {
      qualifiedProspects: number;
      confirmedConsultations: number;
      completedMeetings: number;
    };
    totals: {
      totalDiscovered: number;
      researchCompleted: number;
      leadsQualified: number;
      outreachSent: number;
      positiveResponseRate: number;
      appointmentsScheduled: number;
      meetingsCompleted: number;
      dealsWon: number;
      estimatedPipelineUsd: number;
      actualCollectedUsd: number;
    };
    funnel: Array<{ stage: string; count: number }>;
    byIndustry: Array<{ industry: string; leads: number; qualified: number; won: number }>;
  };
  priorityLeads: LeadRecord[];
  upcomingAppointments: AppointmentRecord[];
}

const FUNNEL_COLORS = [
  "#3B82F6",
  "#60A5FA",
  "#818CF8",
  "#A78BFA",
  "#2DD4BF",
  "#10B981",
  "#38BDF8",
  "#22C55E",
];

export function OverviewClient({
  analytics,
  priorityLeads,
  upcomingAppointments,
}: OverviewProps) {
  const { totals, dailyTargets, todayProgress, funnel } = analytics;

  const kpis = [
    {
      label: "Leads Discovered",
      value: totals.totalDiscovered.toLocaleString("en-US"),
      sub: `${totals.researchCompleted} researched with site evidence`,
      icon: Users,
      tone: "text-blue-400",
    },
    {
      label: "Qualified Prospects",
      value: totals.leadsQualified.toLocaleString("en-US"),
      sub: `${totals.positiveResponseRate}% positive outreach rate`,
      icon: PhoneCall,
      tone: "text-amber-400",
    },
    {
      label: "Confirmed Calls",
      value: totals.appointmentsScheduled.toLocaleString("en-US"),
      sub: `${totals.meetingsCompleted} consultations completed`,
      icon: CalendarCheck,
      tone: "text-emerald-400",
    },
    {
      label: "Actual Collected Revenue",
      value: formatMoney(totals.actualCollectedUsd, "USD"),
      sub: `Est. open pipeline: ${formatMoney(totals.estimatedPipelineUsd, "USD")}`,
      icon: TrendingUp,
      tone: "text-sky-400",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AgencyOS Command Center"
        description="End-to-end automated sales engine across Indian (INR) and international (USD / GBP / AED / AUD) client markets."
        actions={
          <>
            <Link href="/discovery">
              <Button size="md">
                <Compass className="h-4 w-4" aria-hidden="true" />
                Discover Leads
              </Button>
            </Link>
            <Link href="/research">
              <Button variant="secondary" size="md">
                <Bot className="h-4 w-4" aria-hidden="true" />
                AI Research
              </Button>
            </Link>
            <Link href="/scheduler">
              <Button variant="secondary" size="md">
                <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                Call Scheduler
              </Button>
            </Link>
          </>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#94A3B8]">{kpi.label}</span>
                  <Icon className={`h-4 w-4 ${kpi.tone}`} aria-hidden="true" />
                </div>
                <div className="font-mono text-2xl font-semibold tracking-tight text-[#F3F5F8] tabular-nums">
                  {kpi.value}
                </div>
                <div className="text-xs text-[#64748B]">{kpi.sub}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Funnel + Daily Targets */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-[#F3F5F8]">
                Sales Engine Funnel
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Conversion flow from discovery through confirmed consultations and closed retainers
              </p>
            </div>
            <Link href="/analytics">
              <Button variant="ghost" size="sm">
                Full analytics
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnel} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2431" vertical={false} />
                  <XAxis
                    dataKey="stage"
                    tick={{ fill: "#94A3B8", fontSize: 11 }}
                    axisLine={{ stroke: "#232836" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "#64748B", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#12151C",
                      border: "1px solid #2A3042",
                      borderRadius: "8px",
                      color: "#F3F5F8",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {funnel.map((entry, idx) => (
                      <Cell key={entry.stage} fill={FUNNEL_COLORS[idx % FUNNEL_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-[#F3F5F8]">Daily Targets</h2>
              <p className="text-xs text-[#94A3B8]">
                Configurable benchmark goals (not guaranteed outcomes)
              </p>
            </div>
            <Link href="/settings">
              <Button variant="ghost" size="sm">
                Edit
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              {
                label: "Qualified prospects",
                current: todayProgress.qualifiedProspects,
                target: dailyTargets.qualified_prospects,
                color: "bg-blue-500",
              },
              {
                label: "Confirmed consultations",
                current: todayProgress.confirmedConsultations,
                target: dailyTargets.confirmed_consultations,
                color: "bg-emerald-500",
              },
              {
                label: "Completed meetings",
                current: todayProgress.completedMeetings,
                target: dailyTargets.completed_meetings,
                color: "bg-sky-400",
              },
            ].map((item) => {
              const pct = Math.min(100, Math.round((item.current / Math.max(1, item.target)) * 100));
              return (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">{item.label}</span>
                    <span className="font-mono font-medium text-[#F3F5F8] tabular-nums">
                      {item.current} / {item.target}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#1C212D]">
                    <div className={`h-full rounded-full ${item.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}

            <div className="rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-xs text-[#94A3B8]">
              <div className="flex items-center gap-2 font-medium text-[#F3F5F8]">
                <Globe2 className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                Fast-Revenue Multi-Market Tip
              </div>
              <p className="mt-1 leading-relaxed text-[#64748B]">
                Combine steady Indian SMB web retainers (₹50k–₹1.2L) with international clinics and real estate agencies in Austin, London, and Dubai ($2.5k–$6k).
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* High-Priority Leads + Scheduled Calls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-[#F3F5F8]">
                High-Priority Opportunity Queue
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Scored by fit + verified research gaps + buying intent
              </p>
            </div>
            <Link href="/leads">
              <Button variant="ghost" size="sm">
                View all leads
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {priorityLeads.slice(0, 5).map((lead) => (
              <Link
                key={lead.id}
                href={`/leads/${lead.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#171B24]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-[#F3F5F8]">
                      {lead.businessName}
                    </span>
                    <Badge variant="neutral">{lead.countryCode}</Badge>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[#64748B]">
                    {lead.industry} · {lead.city} · {lead.pipelineStage}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                      {lead.latestScore?.totalScore ?? 0}/100
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {formatMoney(lead.estimatedDealValue, lead.marketCurrency)}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-[#F3F5F8]">
                Upcoming &amp; Confirmed Consultations
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Only prospects who explicitly agreed to a consultation slot
              </p>
            </div>
            <Link href="/outreach">
              <Button variant="ghost" size="sm">
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Outreach
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {upcomingAppointments.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[#64748B]">
                No upcoming consultations yet. Qualify interested leads to offer slots.
              </div>
            ) : (
              upcomingAppointments.slice(0, 5).map((appt) => {
                const badgeVariant =
                  appt.status === "confirmed"
                    ? "emerald"
                    : appt.status === "awaiting_confirmation"
                      ? "amber"
                      : appt.status === "completed"
                        ? "sky"
                        : appt.status === "cancelled"
                          ? "rose"
                          : "neutral";
                return (
                  <div
                    key={appt.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#F3F5F8]">
                        {appt.businessName || appt.prospectName}
                      </div>
                      <div className="mt-0.5 text-xs text-[#64748B]">
                        {appt.meetingType} · {formatDateTime(appt.startTime, appt.prospectTimezone)} ({appt.prospectTimezone})
                      </div>
                    </div>
                    <Badge variant={badgeVariant}>{appt.status.replace("_", " ")}</Badge>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
