"use client";

import React, { useState } from "react";
import { Calendar, CheckCircle2, ExternalLink, RefreshCw } from "lucide-react";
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
import type { CalendarSettings } from "@/types/agencyos";

const WEEKDAYS = [
  { num: 0, label: "Sun" },
  { num: 1, label: "Mon" },
  { num: 2, label: "Tue" },
  { num: 3, label: "Wed" },
  { num: 4, label: "Thu" },
  { num: 5, label: "Fri" },
  { num: 6, label: "Sat" },
];

export function CalendarClient({
  initialSettings,
  initialSlots,
  oauthUrl,
}: {
  initialSettings: Omit<CalendarSettings, "accessToken" | "refreshToken">;
  initialSlots: AvailableSlot[];
  oauthUrl: string | null;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [slots, setSlots] = useState(initialSlots);
  const [prospectTzPreview, setProspectTzPreview] = useState("America/New_York");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  function toggleDay(dayNum: number) {
    setSettings((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(dayNum)
        ? prev.workingDays.filter((d) => d !== dayNum)
        : [...prev.workingDays, dayNum].sort(),
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    try {
      const res = await fetch("/api/calendar", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_settings",
          workingDays: settings.workingDays,
          workingHoursStart: settings.workingHoursStart,
          workingHoursEnd: settings.workingHoursEnd,
          meetingDurationMinutes: Number(settings.meetingDurationMinutes),
          bufferMinutes: Number(settings.bufferMinutes),
          minNoticeHours: Number(settings.minNoticeHours),
          maxBookingsPerDay: Number(settings.maxBookingsPerDay),
          timezone: settings.timezone,
        }),
      });
      if (res.ok) {
        await refreshSlots(prospectTzPreview);
        setSavedNotice("Calendar rules saved and availability slots recalculated.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function refreshSlots(tz: string) {
    setProspectTzPreview(tz);
    const res = await fetch(`/api/calendar?prospectTz=${encodeURIComponent(tz)}`);
    if (res.ok) {
      const data = await res.json();
      setSlots(data.availableSlots || []);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Google Calendar Automation & Availability"
        description="Connect Google Calendar via OAuth 2.0 (with automatic .ics fallback) and configure working hours, buffers, daily caps, and timezone conversion."
        actions={
          oauthUrl ? (
            <a href={oauthUrl}>
              <Button>
                <ExternalLink className="h-4 w-4" />
                Connect Google Calendar OAuth
              </Button>
            </a>
          ) : (
            <Badge variant="amber">
              Add GOOGLE_CLIENT_ID &amp; SECRET in Integrations to enable live OAuth
            </Badge>
          )
        }
      />

      {savedNotice ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {savedNotice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Working Hours &amp; Anti-Conflict Rules</h2>
              <p className="text-xs text-[#94A3B8]">
                Provider: {settings.provider} ({settings.accountEmail || "Local .ics fallback"})
              </p>
            </div>
            <Badge variant={settings.status === "connected" ? "emerald" : "neutral"}>
              {settings.status}
            </Badge>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <div className="mb-2 text-xs font-medium text-[#94A3B8]">Working Days</div>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((d) => {
                    const active = settings.workingDays.includes(d.num);
                    return (
                      <button
                        key={d.num}
                        type="button"
                        onClick={() => toggleDay(d.num)}
                        className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium ${
                          active
                            ? "border-blue-500/40 bg-blue-500/15 text-blue-300"
                            : "border-[#232836] bg-[#0E1117] text-[#64748B]"
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Start Time</label>
                  <Input
                    type="time"
                    value={settings.workingHoursStart}
                    onChange={(e) =>
                      setSettings({ ...settings, workingHoursStart: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">End Time</label>
                  <Input
                    type="time"
                    value={settings.workingHoursEnd}
                    onChange={(e) =>
                      setSettings({ ...settings, workingHoursEnd: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">
                    Meeting Duration (min)
                  </label>
                  <Input
                    type="number"
                    min={15}
                    max={120}
                    value={settings.meetingDurationMinutes}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        meetingDurationMinutes: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">
                    Buffer Between Calls (min)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={settings.bufferMinutes}
                    onChange={(e) =>
                      setSettings({ ...settings, bufferMinutes: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">
                    Minimum Booking Notice (hrs)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={72}
                    value={settings.minNoticeHours}
                    onChange={(e) =>
                      setSettings({ ...settings, minNoticeHours: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">
                    Max Meetings Per Day
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={settings.maxBookingsPerDay}
                    onChange={(e) =>
                      setSettings({ ...settings, maxBookingsPerDay: Number(e.target.value) })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Agency Timezone</label>
                <Select
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="America/New_York">America/New_York (EST)</option>
                  <option value="Europe/London">Europe/London (GMT/BST)</option>
                  <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                  <option value="Australia/Sydney">Australia/Sydney (AEST)</option>
                </Select>
              </div>

              <Button type="submit" disabled={saving}>
                <CheckCircle2 className="h-4 w-4" />
                {saving ? "Saving..." : "Save Availability Rules"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Live Multi-Timezone Slot Preview</h2>
              <p className="text-xs text-[#94A3B8]">
                Automatically excludes booked meetings, breaks, buffers, and Google FreeBusy conflicts
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={prospectTzPreview}
                onChange={(e) => refreshSlots(e.target.value)}
                className="h-8 text-xs"
              >
                <option value="America/New_York">Client: US (EST)</option>
                <option value="Europe/London">Client: UK (GMT)</option>
                <option value="Asia/Dubai">Client: Dubai (GST)</option>
                <option value="Asia/Kolkata">Client: India (IST)</option>
                <option value="Australia/Sydney">Client: Sydney (AEST)</option>
              </Select>
              <Button size="sm" variant="ghost" onClick={() => refreshSlots(prospectTzPreview)}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid max-h-[460px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
            {slots.map((s) => (
              <div
                key={s.startIso}
                className="rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-xs"
              >
                <div className="flex items-center gap-1.5 font-medium text-[#F3F5F8]">
                  <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                  {s.labelAgencyTz}
                </div>
                <div className="mt-1 text-[11px] text-[#64748B]">
                  Client local: {s.labelProspectTz}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
