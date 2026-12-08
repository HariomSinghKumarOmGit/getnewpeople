"use client";

import React, { useState } from "react";
import { CheckCircle2, KeyRound, Plug, RefreshCw, Unplug } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  PageHeader,
} from "@/components/ui/primitives";
import { formatDateTime, type IntegrationStatusRecord } from "@/types/agencyos";

const PROVIDER_FIELDS: Record<string, Array<{ key: string; label: string; secret?: boolean; placeholder?: string }>> = {
  ollama: [
    { key: "OLLAMA_BASE_URL", label: "Ollama URL", placeholder: "http://127.0.0.1:11434" },
    { key: "OLLAMA_MODEL", label: "Local Model Name", placeholder: "llama3.2" },
  ],
  gemini: [
    { key: "GEMINI_API_KEY", label: "Gemini API Key", secret: true, placeholder: "AIza..." },
    { key: "GEMINI_MODEL", label: "Model", placeholder: "gemini-4-hydrogen" },
  ],
  openai: [
    { key: "OPENAI_API_KEY", label: "OpenAI API Key", secret: true, placeholder: "sk-..." },
    { key: "OPENAI_MODEL", label: "Model", placeholder: "gpt-4o-mini" },
  ],
  google_places: [
    { key: "GOOGLE_PLACES_API_KEY", label: "Google Places API Key", secret: true, placeholder: "AIza..." },
  ],
  google_calendar: [
    { key: "GOOGLE_CLIENT_ID", label: "Google OAuth Client ID", placeholder: "...apps.googleusercontent.com" },
    { key: "GOOGLE_CLIENT_SECRET", label: "Google OAuth Client Secret", secret: true },
    { key: "GOOGLE_REDIRECT_URI", label: "Redirect URI", placeholder: "http://localhost:3000/api/integrations/google/callback" },
  ],
  gmail_smtp: [
    { key: "SMTP_HOST", label: "SMTP Host", placeholder: "smtp.gmail.com" },
    { key: "SMTP_PORT", label: "SMTP Port", placeholder: "587" },
    { key: "SMTP_USER", label: "Email / Username", placeholder: "you@gmail.com" },
    { key: "SMTP_PASS", label: "App Password", secret: true },
    { key: "SMTP_FROM_NAME", label: "Sender Name", placeholder: "GrowthForge Digital" },
  ],
  whatsapp: [
    { key: "WHATSAPP_ACCESS_TOKEN", label: "Meta Cloud Access Token", secret: true },
    { key: "WHATSAPP_PHONE_NUMBER_ID", label: "Phone Number ID" },
  ],
  exotel: [
    { key: "EXOTEL_ACCOUNT_SID", label: "Account SID" },
    { key: "EXOTEL_API_KEY", label: "API Key", secret: true },
    { key: "EXOTEL_API_TOKEN", label: "API Token", secret: true },
    { key: "EXOTEL_CALLER_ID", label: "ExoPhone Caller ID" },
  ],
  twilio: [
    { key: "TWILIO_ACCOUNT_SID", label: "Account SID" },
    { key: "TWILIO_AUTH_TOKEN", label: "Auth Token", secret: true },
    { key: "TWILIO_FROM_NUMBER", label: "From Number (+1...)" },
  ],
  supabase: [
    { key: "NEXT_PUBLIC_SUPABASE_URL", label: "Supabase Project URL (set in .env.local for SSR)" },
    { key: "NEXT_PUBLIC_SUPABASE_ANON_KEY", label: "Anon Key", secret: true },
  ],
};

export function IntegrationsClient({
  initialIntegrations,
  initialOllama,
}: {
  initialIntegrations: IntegrationStatusRecord[];
  initialOllama: { reachable: boolean; models: string[]; error?: string };
}) {
  const [integrations, setIntegrations] = useState(initialIntegrations);
  const [ollama, setOllama] = useState(initialOllama);
  const [draftValues, setDraftValues] = useState<Record<string, Record<string, string>>>({});
  const [savingProvider, setSavingProvider] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function setField(provider: string, key: string, value: string) {
    setDraftValues((prev) => ({
      ...prev,
      [provider]: { ...(prev[provider] || {}), [key]: value },
    }));
  }

  async function saveProvider(provider: string) {
    const secrets = draftValues[provider] || {};
    if (Object.keys(secrets).length === 0) return;
    setSavingProvider(provider);
    setNotice(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, secrets }),
      });
      if (res.ok) {
        const data = await res.json();
        setIntegrations(data.integrations || []);
        setDraftValues((prev) => ({ ...prev, [provider]: {} }));
        setNotice(`Encrypted credentials saved on server for ${provider}.`);
      }
    } finally {
      setSavingProvider(null);
    }
  }

  async function disconnect(provider: string) {
    const res = await fetch(`/api/integrations?provider=${encodeURIComponent(provider)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = await res.json();
      setIntegrations(data.integrations || []);
      setNotice(`Cleared stored credentials for ${provider}.`);
    }
  }

  async function testOllama() {
    const baseUrl = draftValues.ollama?.OLLAMA_BASE_URL;
    const res = await fetch("/api/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test_ollama", baseUrl }),
    });
    if (res.ok) {
      const data = await res.json();
      setOllama(data);
      setNotice(
        data.reachable
          ? `Ollama is reachable (${data.models.length} local model(s) detected).`
          : `Ollama not reachable locally (${data.error || "run 'ollama serve' and 'ollama pull llama3.2'"}).`
      );
    }
  }

  async function testSupabase() {
    const res = await fetch("/api/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test_supabase" }),
    });
    const data = await res.json();
    setNotice(data.message);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations & API Credentials"
        description="Secrets are AES-256-GCM encrypted on the server and never exposed in plaintext to client components. Free & local options work immediately."
        actions={
          <>
            <Button variant="secondary" onClick={testOllama}>
              <RefreshCw className="h-4 w-4" />
              Test Local Ollama ({ollama.reachable ? "Online" : "Offline"})
            </Button>
            <Button variant="secondary" onClick={testSupabase}>
              <Plug className="h-4 w-4" />
              Test Supabase Connection
            </Button>
          </>
        }
      />

      {notice ? (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-200">
          {notice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {integrations.map((item) => {
          const fields = PROVIDER_FIELDS[item.provider] || [];
          return (
            <Card key={item.provider}>
              <CardHeader>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold">{item.displayName}</h2>
                    {item.isFreeOption ? <Badge variant="emerald">Free Tier / Local</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-xs text-[#94A3B8]">{item.docsNote}</p>
                </div>
                <Badge
                  variant={
                    item.status === "connected" || item.status === "configured"
                      ? "emerald"
                      : item.status === "error"
                        ? "rose"
                        : "neutral"
                  }
                >
                  {item.status}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#232836] bg-[#0E1117] px-3 py-2 text-[#94A3B8]">
                  <span>Usage calls: <strong className="font-mono text-[#F3F5F8]">{item.usageCount}</strong></span>
                  <span>
                    Last sync:{" "}
                    {item.lastSyncedAt ? formatDateTime(item.lastSyncedAt) : "Never"}
                  </span>
                </div>

                {Object.keys(item.maskedConfig).length > 0 ? (
                  <div className="space-y-1 rounded-lg border border-[#232836] bg-[#0B0D11] p-2.5 font-mono text-[11px] text-[#64748B]">
                    {Object.entries(item.maskedConfig).map(([k, v]) => (
                      <div key={k}>
                        {k}: <span className="text-[#94A3B8]">{v}</span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {fields.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    {fields.map((f) => (
                      <div key={f.key}>
                        <label className="mb-1 block text-[11px] text-[#94A3B8]">{f.label}</label>
                        <Input
                          type={f.secret ? "password" : "text"}
                          value={draftValues[item.provider]?.[f.key] || ""}
                          onChange={(e) => setField(item.provider, f.key, e.target.value)}
                          placeholder={f.placeholder || `Enter ${f.key}`}
                          className="h-9 text-xs"
                        />
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => saveProvider(item.provider)}
                        disabled={savingProvider === item.provider}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {savingProvider === item.provider ? "Saving..." : "Save Encrypted Keys"}
                      </Button>
                      {item.status !== "disconnected" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => disconnect(item.provider)}
                        >
                          <Unplug className="h-3.5 w-3.5 text-rose-400" />
                          Disconnect
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Built-in zero-config provider active.
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
