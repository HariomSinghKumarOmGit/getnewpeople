"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MessageSquare, PhoneCall, Send, ShieldBan } from "lucide-react";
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
import { formatDateTime, type ConversationMessage, type LeadRecord } from "@/types/agencyos";

export function ConversationsClient({
  initialMessages,
  leads,
}: {
  initialMessages: ConversationMessage[];
  leads: LeadRecord[];
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [leadId, setLeadId] = useState(leads[0]?.id || "");
  const [channel, setChannel] = useState<ConversationMessage["channel"]>("email");
  const [direction, setDirection] = useState<"inbound" | "outbound">("inbound");
  const [sentiment, setSentiment] = useState<ConversationMessage["sentiment"]>("positive");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);

  async function refresh() {
    const res = await fetch("/api/conversations");
    if (res.ok) {
      const data = await res.json();
      setMessages(data.conversations || []);
    }
  }

  async function handleLog(e: React.FormEvent) {
    e.preventDefault();
    if (!leadId || !text.trim()) return;
    setLoading(true);
    try {
      const lead = leads.find((l) => l.id === leadId);
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          channel,
          direction,
          senderLabel:
            direction === "inbound"
              ? lead?.primaryContact?.contactName || lead?.businessName || "Prospect"
              : "AgencyOS Team",
          subject: subject || null,
          messageText: text,
          sentiment,
        }),
      });
      if (res.ok) {
        setText("");
        setSubject("");
        await refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Conversations"
        description="Track inbound replies, callback requests, opt-outs, and follow-up threads across Email, WhatsApp, Phone, and Opt-in Web Forms."
        actions={
          <Link href="/qualification">
            <Button>
              <PhoneCall className="h-4 w-4" />
              Qualify Callback Requests
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Log Reply or Note</h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLog} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Lead</label>
                <Select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.businessName}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Channel</label>
                  <Select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as ConversationMessage["channel"])}
                  >
                    <option value="email">Email</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="phone">Phone</option>
                    <option value="web_form">Opt-in Form</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Direction</label>
                  <Select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as "inbound" | "outbound")}
                  >
                    <option value="inbound">Inbound Reply</option>
                    <option value="outbound">Outbound Note</option>
                  </Select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Intent / Sentiment</label>
                <Select
                  value={sentiment}
                  onChange={(e) =>
                    setSentiment(e.target.value as ConversationMessage["sentiment"])
                  }
                >
                  <option value="positive">Positive (Interested)</option>
                  <option value="callback_requested">Callback Requested (Unlocks AI Call)</option>
                  <option value="neutral">Neutral</option>
                  <option value="negative">Negative / Not Interested</option>
                  <option value="opt_out">Opt-Out (Auto-Suppress)</option>
                </Select>
              </div>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject (optional)"
              />
              <Textarea
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste prospect reply or message content..."
                required
              />
              <Button type="submit" className="w-full" disabled={loading}>
                <Send className="h-4 w-4" />
                Save Message &amp; Update Consent
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-blue-400" />
              <h2 className="text-sm font-semibold">Unified Conversation Feed</h2>
            </div>
            <span className="text-xs text-[#64748B]">{messages.length} threads</span>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {messages.map((m) => (
              <div key={m.id} className="space-y-2 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/leads/${m.leadId}`}
                      className="text-sm font-semibold text-[#F3F5F8] hover:text-blue-400"
                    >
                      {m.businessName}
                    </Link>
                    <Badge variant="neutral">{m.channel}</Badge>
                    <Badge variant={m.direction === "inbound" ? "accent" : "neutral"}>
                      {m.direction}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        m.sentiment === "positive" || m.sentiment === "callback_requested"
                          ? "emerald"
                          : m.sentiment === "opt_out" || m.sentiment === "negative"
                            ? "rose"
                            : "neutral"
                      }
                    >
                      {m.sentiment === "opt_out" ? <ShieldBan className="h-3 w-3" /> : null}
                      {m.sentiment.replace("_", " ")}
                    </Badge>
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {formatDateTime(m.createdAt)}
                    </span>
                  </div>
                </div>
                {m.subject ? <div className="font-medium text-[#F3F5F8]">{m.subject}</div> : null}
                <p className="rounded-lg border border-[#232836] bg-[#0E1117] p-3 text-[#94A3B8]">
                  {m.messageText}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
