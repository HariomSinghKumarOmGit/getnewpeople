"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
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
import type { AvailableSlot } from "@/lib/services/calendar";
import {
  formatDateTime,
  type AppointmentRecord,
  type AppointmentStatus,
  type DailyTargets,
  type LeadRecord,
} from "@/types/agencyos";

function statusBadgeVariant(status: AppointmentStatus) {
  if (status === "confirmed") return "emerald" as const;
  if (status === "awaiting_confirmation" || status === "reschedule_requested")
    return "amber" as const;
  if (status === "completed") return "sky" as const;
  if (status === "cancelled" || status === "no_show") return "rose" as const;
  return "neutral" as const;
}

export function SchedulerClient({
  initialAppointments,
  initialSlots,
  leads,
  dailyTargets,
  defaultLeadId,
  serverNowIso,
}: {
  initialAppointments: AppointmentRecord[];
  initialSlots: AvailableSlot[];
  leads: LeadRecord[];
  dailyTargets: DailyTargets;
  defaultLeadId?: string;
  serverNowIso: string;
}) {
  const [appointments, setAppointments] = useState(initialAppointments);
  const [slots, setSlots] = useState(initialSlots);
  const [filterTab, setFilterTab] = useState<
    "all" | "today" | "upcoming" | "pending" | "completed" | "no_show"
  >("all");

  // Booking form
  const qualifiedOrInterested = leads.filter(
    (l) => l.consentStatus !== "opted_out" && l.consentStatus !== "dnd_blocked"
  );
  const [leadId, setLeadId] = useState(
    defaultLeadId || qualifiedOrInterested[0]?.id || ""
  );
  const [selectedSlotIso, setSelectedSlotIso] = useState(initialSlots[0]?.startIso || "");
  const [meetingType, setMeetingType] = useState("Discovery Consultation");
  const [prospectName, setProspectName] = useState(
    leads.find((l) => l.id === (defaultLeadId || qualifiedOrInterested[0]?.id))?.primaryContact
      ?.contactName || ""
  );
  const [prospectEmail, setProspectEmail] = useState(
    leads.find((l) => l.id === (defaultLeadId || qualifiedOrInterested[0]?.id))?.primaryContact
      ?.email || ""
  );
  const [prospectAgreed, setProspectAgreed] = useState(false);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const selectedLead = leads.find((l) => l.id === leadId);

  function handleLeadChange(id: string) {
    setLeadId(id);
    const l = leads.find((x) => x.id === id);
    setProspectName(l?.primaryContact?.contactName || l?.businessName || "");
    setProspectEmail(l?.primaryContact?.email || "");
  }

  async function refresh() {
    const tz = selectedLead?.timezone || "Asia/Kolkata";
    const res = await fetch(`/api/calendar?prospectTz=${encodeURIComponent(tz)}`);
    if (res.ok) {
      const data = await res.json();
      setAppointments(data.appointments || []);
      setSlots(data.availableSlots || []);
      if (data.availableSlots?.[0]?.startIso) {
        setSelectedSlotIso(data.availableSlots[0].startIso);
      }
    }
  }

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    const slot = slots.find((s) => s.startIso === selectedSlotIso);
    if (!slot || !leadId) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          prospectName: prospectName || selectedLead?.businessName || "Prospect",
          prospectEmail: prospectEmail || null,
          prospectPhone: selectedLead?.primaryContact?.phone || null,
          meetingType,
          startTime: slot.startIso,
          endTime: slot.endIso,
          prospectTimezone: selectedLead?.timezone || "Asia/Kolkata",
          prospectAgreed,
          status: "confirmed",
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Booking failed." });
        return;
      }
      setProspectAgreed(false);
      setNotes("");
      setFeedback({
        type: "ok",
        text: `Booked consultation for ${data.appointment.businessName || data.appointment.prospectName}!`,
      });
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleStatusChange(appointmentId: string, status: AppointmentStatus) {
    await fetch("/api/calendar", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_appointment", appointmentId, status }),
    });
    await refresh();
  }

  const todayKey = serverNowIso.slice(0, 10);
  const nowMs = new Date(serverNowIso).getTime();
  const filtered = useMemo(() => {
    return appointments.filter((a) => {
      if (filterTab === "today") return a.startTime.slice(0, 10) === todayKey;
      if (filterTab === "upcoming")
        return new Date(a.startTime).getTime() >= nowMs && a.status !== "cancelled";
      if (filterTab === "pending")
        return a.status === "awaiting_confirmation" || a.status === "reschedule_requested";
      if (filterTab === "completed") return a.status === "completed";
      if (filterTab === "no_show") return a.status === "no_show" || a.status === "no_response";
      return true;
    });
  }, [appointments, filterTab, todayKey, nowMs]);

  const confirmedToday = appointments.filter(
    (a) => a.startTime.slice(0, 10) === todayKey && a.status === "confirmed"
  ).length;
  const completedTotal = appointments.filter((a) => a.status === "completed").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Sales Scheduler"
        description="Color-coded consultation calendar. Only confirmed or explicitly agreed qualified prospects can occupy calendar slots."
        actions={
          <Link href="/calendar">
            <Button variant="secondary">
              <Calendar className="h-4 w-4" />
              Availability Rules &amp; Google OAuth
            </Button>
          </Link>
        }
      />

      {/* Color legend & daily targets */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="emerald">Confirmed</Badge>
            <Badge variant="amber">Awaiting Confirmation</Badge>
            <Badge variant="sky">Completed</Badge>
            <Badge variant="rose">Cancelled / No-Show</Badge>
            <Badge variant="neutral">No Response</Badge>
          </div>
          <div className="font-mono text-[#94A3B8]">
            Today Confirmed: <strong className="text-emerald-400">{confirmedToday}</strong> / {dailyTargets.confirmed_consultations} target · Completed Total: <strong className="text-sky-400">{completedTotal}</strong>
          </div>
        </CardContent>
      </Card>

      {feedback ? (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Book Agreed Consultation */}
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Book Confirmed Consultation</h2>
              <p className="text-xs text-[#94A3B8]">Prevents double-bookings &amp; unconfirmed spam</p>
            </div>
            <CalendarPlus className="h-4 w-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <form onSubmit={handleBook} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Qualified Prospect</label>
                <Select value={leadId} onChange={(e) => handleLeadChange(e.target.value)}>
                  {qualifiedOrInterested.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.businessName} ({l.city} · {l.timezone})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Prospect Contact Name</label>
                <Input
                  value={prospectName}
                  onChange={(e) => setProspectName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Prospect Email</label>
                <Input
                  type="email"
                  value={prospectEmail}
                  onChange={(e) => setProspectEmail(e.target.value)}
                  placeholder="For calendar invitation"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Meeting Type</label>
                <Input
                  value={meetingType}
                  onChange={(e) => setMeetingType(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">
                  Available Free Slot (Agency TZ / Prospect TZ)
                </label>
                <Select
                  value={selectedSlotIso}
                  onChange={(e) => setSelectedSlotIso(e.target.value)}
                >
                  {slots.map((s) => (
                    <option key={s.startIso} value={s.startIso}>
                      {s.labelAgencyTz} (Client: {s.labelProspectTz})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Qualification Summary / Notes</label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Budget, scope, timeline..."
                />
              </div>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-xs text-[#94A3B8]">
                <input
                  type="checkbox"
                  checked={prospectAgreed}
                  onChange={(e) => setProspectAgreed(e.target.checked)}
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  I confirm the prospect explicitly agreed to attend this meeting slot.
                </span>
              </label>

              <Button type="submit" className="w-full" disabled={loading || slots.length === 0}>
                <CheckCircle2 className="h-4 w-4" />
                {loading ? "Booking..." : "Create Calendar Appointment"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Daily Appointments List */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["today", "Today"],
                  ["upcoming", "Upcoming"],
                  ["pending", "Pending"],
                  ["completed", "Completed"],
                  ["no_show", "No-Shows"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterTab(key)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium ${
                    filterTab === key
                      ? "bg-blue-600/20 text-blue-300"
                      : "text-[#94A3B8] hover:bg-[#171B24]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                No appointments in this filter.
              </div>
            ) : (
              filtered.map((appt) => (
                <div key={appt.id} className="space-y-2.5 p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link
                        href={`/leads/${appt.leadId}`}
                        className="text-sm font-semibold text-[#F3F5F8] hover:text-blue-400"
                      >
                        {appt.businessName || appt.prospectName}
                      </Link>
                      <div className="mt-0.5 text-[#94A3B8]">
                        {appt.prospectName} · {appt.meetingType}
                      </div>
                    </div>
                    <Badge variant={statusBadgeVariant(appt.status)}>
                      {appt.status.replace(/_/g, " ")}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-[#64748B]">
                    <span className="inline-flex items-center gap-1 font-mono text-[#F3F5F8]">
                      <Clock className="h-3.5 w-3.5 text-blue-400" />
                      {formatDateTime(appt.startTime, appt.prospectTimezone)}
                    </span>
                    <span>Client TZ: {appt.prospectTimezone}</span>
                    {appt.googleEventId ? (
                      <Badge variant="emerald">Synced to Google Calendar</Badge>
                    ) : null}
                  </div>

                  {appt.notes ? (
                    <p className="rounded-lg border border-[#232836] bg-[#0E1117] p-2.5 text-[#94A3B8]">
                      {appt.notes}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <a href={`/api/calendar?icsAppointmentId=${appt.id}`}>
                      <Button size="sm" variant="ghost">
                        <Download className="h-3.5 w-3.5" />
                        Download .ics Invite
                      </Button>
                    </a>
                    <div className="flex flex-wrap gap-1.5">
                      {appt.status !== "confirmed" ? (
                        <Button
                          size="sm"
                          variant="emerald"
                          onClick={() => handleStatusChange(appt.id, "confirmed")}
                        >
                          Confirm
                        </Button>
                      ) : null}
                      {appt.status !== "completed" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleStatusChange(appt.id, "completed")}
                        >
                          Mark Completed
                        </Button>
                      ) : null}
                      {appt.status !== "no_show" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleStatusChange(appt.id, "no_show")}
                        >
                          No-Show
                        </Button>
                      ) : null}
                      {appt.status !== "cancelled" ? (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleStatusChange(appt.id, "cancelled")}
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </div>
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
