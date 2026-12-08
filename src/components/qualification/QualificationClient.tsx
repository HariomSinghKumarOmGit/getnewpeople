"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  CheckCircle2,
  PhoneCall,
  ShieldCheck,
  Trash2,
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
  Textarea,
} from "@/components/ui/primitives";
import { QUALIFICATION_SCRIPT_QUESTIONS } from "@/lib/services/telephony";
import type {
  AIProviderType,
  CallQualificationRecord,
  LeadRecord,
} from "@/types/agencyos";

export function QualificationClient({
  initialQualifications,
  leads,
  agencyName,
}: {
  initialQualifications: CallQualificationRecord[];
  leads: LeadRecord[];
  agencyName: string;
}) {
  const [qualifications, setQualifications] = useState(initialQualifications);
  const [leadId, setLeadId] = useState(
    leads.find((l) => l.consentStatus === "callback_requested" || l.consentStatus === "opted_in")?.id ||
      leads[0]?.id ||
      ""
  );
  const [provider, setProvider] = useState<"ai_simulator" | "exotel" | "twilio" | "human_sdr">(
    "ai_simulator"
  );
  const [aiProvider, setAiProvider] = useState<AIProviderType>("local_heuristic");
  const [consentToRecord, setConsentToRecord] = useState(true);
  const [retentionDays, setRetentionDays] = useState(90);
  const [transcriptText, setTranscriptText] = useState(
    `ASSISTANT: Hello, this is the virtual assistant calling on behalf of ${agencyName}. You recently expressed interest in our services. Is this a convenient time for a quick conversation?
PROSPECT: Yes, go ahead. We run a dental clinic and need a website redesign and Instagram marketing.
ASSISTANT: Got it. Do you have an estimated budget range and ideal start timeline?
PROSPECT: Around ₹70,000 and we want to start within 30 days. Yes, I am the decision maker. Please share available meeting slots.`
  );
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const selectedLead = leads.find((l) => l.id === leadId);

  async function refresh() {
    const res = await fetch("/api/qualification");
    if (res.ok) {
      const data = await res.json();
      setQualifications(data.qualifications || []);
    }
  }

  async function handleRunQualification(e: React.FormEvent) {
    e.preventDefault();
    if (!leadId) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/qualification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "initiate_call_and_extract",
          leadId,
          provider,
          consentToRecord,
          retentionDays,
          transcriptText,
          aiProvider,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Qualification blocked." });
        return;
      }
      setFeedback({
        type: "ok",
        text: `Qualification saved (${data.extracted?.interestLevel}): ${data.extracted?.summary}`,
      });
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteTranscript(callSessionId: string) {
    await fetch("/api/qualification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_transcript", callSessionId }),
    });
    await refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Qualification & Call Transcripts"
        description="Consent-gated qualification calls with automated assistant disclosure, non-coercive script, structured transcript extraction, and privacy retention controls."
        actions={
          <Link href="/scheduler">
            <Button variant="secondary">
              <CalendarPlus className="h-4 w-4" />
              Schedule Qualified Leads
            </Button>
          </Link>
        }
      />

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
        {/* Call + Transcript Runner */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Run Consent-Gated Qualification</h2>
              <p className="text-xs text-[#94A3B8]">
                Only callback_requested or opted_in leads pass the telephony gate
              </p>
            </div>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRunQualification} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Prospect Lead</label>
                <Select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.businessName} [{l.consentStatus}]
                    </option>
                  ))}
                </Select>
                {selectedLead ? (
                  <div className="mt-1 text-[11px] text-[#64748B]">
                    Consent:{" "}
                    <span
                      className={
                        selectedLead.consentStatus === "opted_in" ||
                        selectedLead.consentStatus === "callback_requested"
                          ? "text-emerald-400"
                          : "text-amber-400"
                      }
                    >
                      {selectedLead.consentStatus}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Telephony Mode</label>
                  <Select
                    value={provider}
                    onChange={(e) =>
                      setProvider(
                        e.target.value as "ai_simulator" | "exotel" | "twilio" | "human_sdr"
                      )
                    }
                  >
                    <option value="ai_simulator">AI Assistant Simulator</option>
                    <option value="human_sdr">Human SDR Call Log</option>
                    <option value="exotel">Exotel (India TRAI)</option>
                    <option value="twilio">Twilio (Global)</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Extractor AI</label>
                  <Select
                    value={aiProvider}
                    onChange={(e) => setAiProvider(e.target.value as AIProviderType)}
                  >
                    <option value="local_heuristic">Local (Free)</option>
                    <option value="ollama">Ollama Local</option>
                    <option value="gemini">Gemini API</option>
                  </Select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">
                  Call Transcript (Discloses AI Identity Up Front)
                </label>
                <Textarea
                  rows={7}
                  value={transcriptText}
                  onChange={(e) => setTranscriptText(e.target.value)}
                  className="text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center gap-2 text-[#94A3B8]">
                  <input
                    type="checkbox"
                    checked={consentToRecord}
                    onChange={(e) => setConsentToRecord(e.target.checked)}
                    className="accent-blue-500"
                  />
                  Store transcript
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#64748B]">Retention (d):</span>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                <PhoneCall className="h-4 w-4" />
                {loading ? "Processing..." : "Run Call & Extract Qualification"}
              </Button>
            </form>

            <div className="mt-4 rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-[11px] text-[#94A3B8]">
              <div className="font-semibold text-[#F3F5F8]">Approved 7-Question Script</div>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#64748B]">
                {QUALIFICATION_SCRIPT_QUESTIONS.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ol>
            </div>
          </CardContent>
        </Card>

        {/* Qualification Reports */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Structured Qualification Reports</h2>
              <p className="text-xs text-[#94A3B8]">
                Extracted service fit, budget, timeline, decision maker, and privacy deletion controls
              </p>
            </div>
            <span className="text-xs text-[#64748B]">{qualifications.length} records</span>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {qualifications.map((q) => (
              <div key={q.id} className="space-y-3 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/leads/${q.leadId}`}
                      className="text-sm font-semibold text-[#F3F5F8] hover:text-blue-400"
                    >
                      {q.businessName}
                    </Link>
                    <Badge
                      variant={
                        q.interestLevel === "high"
                          ? "emerald"
                          : q.interestLevel === "declined"
                            ? "rose"
                            : "amber"
                      }
                    >
                      Interest: {q.interestLevel}
                    </Badge>
                    <Badge variant="neutral">{q.provider}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    {q.interestLevel === "high" ? (
                      <Link href={`/scheduler?leadId=${q.leadId}`}>
                        <Button size="sm" variant="emerald">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Book Consultation
                        </Button>
                      </Link>
                    ) : null}
                    {q.callSessionId && !q.transcriptDeleted ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteTranscript(q.callSessionId!)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                        Delete Transcript
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#232836] bg-[#0E1117] p-3 sm:grid-cols-4">
                  <div>
                    <span className="text-[#64748B]">Service:</span>{" "}
                    <span className="text-[#F3F5F8]">{q.requestedService || "TBD"}</span>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Budget:</span>{" "}
                    <span className="font-mono text-emerald-300">{q.budgetRange || "TBD"}</span>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Timeline:</span>{" "}
                    <span className="text-[#F3F5F8]">{q.timeline || "TBD"}</span>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Decision Maker:</span>{" "}
                    <span className="text-[#F3F5F8]">{q.decisionMakerStatus || "unknown"}</span>
                  </div>
                </div>

                <p className="text-[#94A3B8]">{q.summary}</p>
                {q.transcriptText ? (
                  <pre className="whitespace-pre-wrap rounded-lg border border-[#232836] bg-[#0B0D11] p-3 font-mono text-[11px] text-[#64748B]">
                    {q.transcriptText}
                  </pre>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
