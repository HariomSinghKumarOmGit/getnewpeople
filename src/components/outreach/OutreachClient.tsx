"use client";

import React, { useState } from "react";
import {
  Check,
  Mail,
  Plus,
  Send,
  ShieldBan,
  Sparkles,
  X,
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
import type {
  AIProviderType,
  LeadRecord,
  OutreachCampaignRecord,
  OutreachMessageRecord,
} from "@/types/agencyos";

export function OutreachClient({
  initialCampaigns,
  initialMessages,
  leads,
  suppressionCount,
}: {
  initialCampaigns: OutreachCampaignRecord[];
  initialMessages: OutreachMessageRecord[];
  leads: LeadRecord[];
  suppressionCount: number;
}) {
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [messages, setMessages] = useState(initialMessages);
  const [campName, setCampName] = useState("");
  const [campChannel, setCampChannel] = useState<"email" | "whatsapp">("email");
  const [draftLeadId, setDraftLeadId] = useState(
    leads.find((l) => l.consentStatus !== "opted_out")?.id || ""
  );
  const [draftChannel, setDraftChannel] = useState<"email" | "whatsapp">("email");
  const [aiProvider, setAiProvider] = useState<AIProviderType>("local_heuristic");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function refresh() {
    const res = await fetch("/api/outreach");
    if (res.ok) {
      const data = await res.json();
      setCampaigns(data.campaigns || []);
      setMessages(data.messages || []);
    }
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!campName.trim()) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_campaign",
          name: campName,
          channel: campChannel,
          sequenceSteps: [
            { day: 1, label: "Day 1: Initial personalized note", templateHint: "Verified findings" },
            { day: 3, label: "Day 3: Follow-up (if permitted)", templateHint: "Concise value idea" },
            { day: 6, label: "Day 6: Final follow-up + opt-out", templateHint: "Polite close" },
          ],
        }),
      });
      if (res.ok) {
        setCampName("");
        setNotice({ type: "ok", text: "Campaign created in awaiting_approval status." });
        await refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleApproveCampaign(campaignId: string) {
    setLoading(true);
    try {
      await fetch("/api/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_campaign", campaignId }),
      });
      setNotice({ type: "ok", text: "Campaign manually approved and activated." });
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleDraftMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!draftLeadId) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "draft_message",
          leadId: draftLeadId,
          campaignId: campaigns.find((c) => c.status === "active")?.id || null,
          channel: draftChannel,
          aiProvider,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Draft blocked." });
        return;
      }
      setNotice({
        type: "ok",
        text: `Draft generated (${data.usedProvider}) awaiting manual review before delivery.`,
      });
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleApproveAndSend(messageId: string) {
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_and_send", messageId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Send blocked." });
        await refresh();
        return;
      }
      setNotice({
        type: data.delivery?.delivered ? "ok" : "err",
        text: data.delivery?.delivered
          ? `Delivered via ${data.delivery.provider}!`
          : data.delivery?.error || "Approved, but email/WhatsApp delivery requires credentials in Integrations.",
      });
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleReject(messageId: string) {
    await fetch("/api/outreach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reject_message", messageId }),
    });
    await refresh();
  }

  async function handleMarkReply(
    messageId: string,
    sentiment: "positive" | "negative" | "opt_out" | "callback_requested"
  ) {
    const replyText =
      sentiment === "opt_out"
        ? "Please unsubscribe / stop emailing us."
        : sentiment === "callback_requested"
          ? "Interested — please call me back to discuss details."
          : sentiment === "positive"
            ? "Thanks! Yes, please share consultation slots."
            : "Not looking for this right now.";

    await fetch("/api/outreach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "log_reply", messageId, sentiment, replyText }),
    });
    setNotice({
      type: "ok",
      text:
        sentiment === "opt_out"
          ? "Opt-out logged and added to Suppression List automatically."
          : `Reply recorded (${sentiment}).`,
    });
    await refresh();
  }

  const stats = {
    drafted: messages.length,
    sent: messages.filter((m) => ["sent", "delivered", "positive_reply", "negative_reply", "opted_out"].includes(m.deliveryStatus)).length,
    positive: messages.filter((m) => m.deliveryStatus === "positive_reply").length,
    optedOut: messages.filter((m) => m.deliveryStatus === "opted_out").length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outreach Campaigns & Approval Queue"
        description="Hybrid human-approved outreach grounded in verified research findings. Respects consent, channel rules, and automatic opt-out suppression."
        actions={<Badge variant="rose"><ShieldBan className="h-3.5 w-3.5" /> {suppressionCount} Suppressed Contacts</Badge>}
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card><CardContent><div className="text-xs text-[#94A3B8]">Drafted</div><div className="mt-1 font-mono text-2xl font-semibold">{stats.drafted}</div></CardContent></Card>
        <Card><CardContent><div className="text-xs text-[#94A3B8]">Sent / Delivered</div><div className="mt-1 font-mono text-2xl font-semibold text-blue-400">{stats.sent}</div></CardContent></Card>
        <Card><CardContent><div className="text-xs text-[#94A3B8]">Positive Replies</div><div className="mt-1 font-mono text-2xl font-semibold text-emerald-400">{stats.positive}</div></CardContent></Card>
        <Card><CardContent><div className="text-xs text-[#94A3B8]">Opt-Outs Stopped</div><div className="mt-1 font-mono text-2xl font-semibold text-rose-400">{stats.optedOut}</div></CardContent></Card>
      </div>

      {notice ? (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            notice.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Generate Personalized Draft + Campaign Builder */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-semibold">Generate Personalized Draft</h2>
                <p className="text-xs text-[#94A3B8]">Uses verified research evidence only</p>
              </div>
              <Sparkles className="h-4 w-4 text-blue-400" />
            </CardHeader>
            <CardContent>
              <form onSubmit={handleDraftMessage} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Select Lead</label>
                  <Select value={draftLeadId} onChange={(e) => setDraftLeadId(e.target.value)}>
                    {leads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.businessName} ({l.consentStatus})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs text-[#94A3B8]">Channel</label>
                    <Select
                      value={draftChannel}
                      onChange={(e) => setDraftChannel(e.target.value as "email" | "whatsapp")}
                    >
                      <option value="email">Email (Gmail / SMTP)</option>
                      <option value="whatsapp">WhatsApp (Opt-in only)</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#94A3B8]">AI Engine</label>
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
                <Button type="submit" className="w-full" disabled={loading}>
                  <Mail className="h-4 w-4" />
                  Draft Personalized Message
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Outreach Sequences</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleCreateCampaign} className="space-y-2.5">
                <Input
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  placeholder="New sequence name (e.g., Austin Clinics)"
                  required
                />
                <div className="flex gap-2">
                  <Select
                    value={campChannel}
                    onChange={(e) => setCampChannel(e.target.value as "email" | "whatsapp")}
                  >
                    <option value="email">Email sequence (Day 1 → 3 → 6)</option>
                    <option value="whatsapp">WhatsApp opt-in follow-up</option>
                  </Select>
                  <Button type="submit" size="md" disabled={loading}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </form>

              <div className="space-y-2 pt-2">
                {campaigns.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#F3F5F8]">{c.name}</span>
                      <Badge variant={c.status === "active" ? "emerald" : "amber"}>
                        {c.status}
                      </Badge>
                    </div>
                    <div className="mt-1 text-[#64748B]">
                      {c.channel} · {c.sequenceSteps.length} steps
                    </div>
                    {c.status !== "active" ? (
                      <Button
                        size="sm"
                        variant="emerald"
                        className="mt-2 w-full"
                        onClick={() => handleApproveCampaign(c.id)}
                      >
                        Approve &amp; Activate Campaign
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Approval & Delivery Queue */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold">Message Review &amp; Tracking</h2>
              <p className="text-xs text-[#94A3B8]">
                Approve drafts before sending; track delivery, replies, and instant opt-outs
              </p>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {messages.map((m) => (
              <div key={m.id} className="space-y-3 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-[#F3F5F8]">
                      {m.businessName}
                    </span>
                    <span className="ml-2 text-[#64748B]">
                      {m.channel === "email" ? m.recipientEmail || "No email" : m.recipientPhone || "No phone"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        m.approvalStatus === "approved"
                          ? "emerald"
                          : m.approvalStatus === "rejected"
                            ? "rose"
                            : "amber"
                      }
                    >
                      {m.approvalStatus.replace("_", " ")}
                    </Badge>
                    <Badge
                      variant={
                        m.deliveryStatus === "positive_reply"
                          ? "emerald"
                          : m.deliveryStatus === "opted_out" || m.deliveryStatus === "blocked_suppression" || m.deliveryStatus === "failed"
                            ? "rose"
                            : "accent"
                      }
                    >
                      {m.deliveryStatus.replace("_", " ")}
                    </Badge>
                  </div>
                </div>

                {m.subject ? (
                  <div className="font-medium text-[#F3F5F8]">Subject: {m.subject}</div>
                ) : null}
                <pre className="whitespace-pre-wrap rounded-lg border border-[#232836] bg-[#0E1117] p-3 font-sans text-xs leading-relaxed text-[#94A3B8]">
                  {m.body}
                </pre>

                {m.errorMessage ? (
                  <div className="text-amber-300">Note: {m.errorMessage}</div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {m.personalizationEvidence.map((ev, idx) => (
                      <Badge key={idx} variant="neutral">
                        Evidence: {ev}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {m.approvalStatus === "pending_approval" || m.deliveryStatus === "draft" || m.deliveryStatus === "failed" ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => handleApproveAndSend(m.id)}
                          disabled={loading}
                        >
                          <Send className="h-3.5 w-3.5" />
                          Approve &amp; Send
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleReject(m.id)}
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </>
                    ) : null}

                    {["sent", "delivered"].includes(m.deliveryStatus) ? (
                      <>
                        <Button
                          size="sm"
                          variant="emerald"
                          onClick={() => handleMarkReply(m.id, "callback_requested")}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Log Callback Request
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleMarkReply(m.id, "opt_out")}
                        >
                          Log Opt-Out
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
