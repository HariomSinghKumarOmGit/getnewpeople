"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Compass,
  FileSpreadsheet,
  Globe,
  Plus,
  Search,
  Sparkles,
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
import { MARKET_PRESETS, TARGET_INDUSTRIES } from "@/types/agencyos";

interface DiscoveryRun {
  id: string;
  provider: string;
  country: string;
  state: string | null;
  city: string;
  industry: string;
  keywords: string | null;
  status: string;
  discoveredCount: number;
  deduplicatedCount: number;
  quotaUsed: number;
  createdAt: string;
}

export function DiscoveryClient({
  initialRuns,
  googlePlacesConfigured,
}: {
  initialRuns: DiscoveryRun[];
  googlePlacesConfigured: boolean;
}) {
  const [tab, setTab] = useState<"search" | "csv" | "manual">("search");
  const [runs, setRuns] = useState<DiscoveryRun[]>(initialRuns);

  // Search form state
  const [countryCode, setCountryCode] = useState("IN");
  const [country, setCountry] = useState("India");
  const [stateName, setStateName] = useState("Uttar Pradesh");
  const [city, setCity] = useState("Noida");
  const [industry, setIndustry] = useState<string>(TARGET_INDUSTRIES[0]);
  const [category, setCategory] = useState("");
  const [keywords, setKeywords] = useState("");
  const [provider, setProvider] = useState<"auto" | "google_places" | "openstreetmap">("auto");
  const [websiteFilter, setWebsiteFilter] = useState<"any" | "has_website" | "no_website">("any");
  const [socialFilter, setSocialFilter] = useState<"any" | "has_instagram" | "has_facebook" | "has_linkedin">("any");
  const [limit, setLimit] = useState(15);

  // CSV form state
  const [csvText, setCsvText] = useState(
    "business_name,industry,country,state,city,website,email,phone,instagram\nLotus Ridge Realty,Real Estate Agencies,India,Uttar Pradesh,Noida,https://lotusridge.example,hello@lotusridge.example,+91 98100 11223,https://instagram.com/lotusridgerealty"
  );

  // Opt-in manual lead state
  const [manualName, setManualName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualWebsite, setManualWebsite] = useState("");
  const [manualContact, setManualContact] = useState("");
  const [manualConsent, setManualConsent] = useState<"opted_in" | "callback_requested">("opted_in");

  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  function applyMarketPreset(code: string, presetCity?: string, presetState?: string) {
    const preset = MARKET_PRESETS.find((m) => m.code === code);
    if (!preset) return;
    setCountryCode(preset.code);
    setCountry(preset.country);
    const first = preset.sampleCities[0];
    setCity(presetCity || first.city);
    setStateName(presetState || first.state);
  }

  async function refreshRuns() {
    const res = await fetch("/api/discovery");
    if (res.ok) {
      const data = await res.json();
      setRuns(data.runs || []);
    }
  }

  async function handleRunSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "search",
          provider,
          country,
          countryCode,
          state: stateName,
          city,
          industry,
          category: category || undefined,
          keywords: keywords || undefined,
          websiteFilter,
          socialFilter,
          limit,
          autoQueueResearch: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Discovery failed." });
        return;
      }
      setFeedback({
        type: "ok",
        text: `Discovered ${data.discoveredTotal} matching businesses via ${data.providerUsed}: added ${data.insertedCount} new leads (${data.duplicateCount} duplicates skipped). ${data.notice || ""}`,
      });
      await refreshRuns();
    } catch {
      setFeedback({ type: "err", text: "Network error during discovery." });
    } finally {
      setLoading(false);
    }
  }

  async function handleCsvImport(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "csv",
          csvText,
          country,
          countryCode,
          industry,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "CSV import failed." });
        return;
      }
      setFeedback({
        type: "ok",
        text: `Imported ${data.insertedCount} leads from CSV (${data.duplicateCount} duplicates skipped).`,
      });
      await refreshRuns();
    } finally {
      setLoading(false);
    }
  }

  async function handleManualLead(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName: manualName,
          industry,
          country,
          countryCode,
          state: stateName,
          city,
          websiteUrl: manualWebsite,
          contactName: manualContact,
          email: manualEmail,
          phone: manualPhone,
          consentStatus: manualConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Could not create lead." });
        return;
      }
      setFeedback({
        type: "ok",
        text: `Added opt-in lead "${data.lead?.businessName}" and scored automatically.`,
      });
      setManualName("");
      setManualEmail("");
      setManualPhone("");
      setManualWebsite("");
      setManualContact("");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lead Discovery Engine"
        description="Discover eligible businesses in India or high-ticket international cities using Google Places API, free OpenStreetMap Overpass, CSV import, or opt-in intake."
        actions={
          <Link href="/leads">
            <Button variant="secondary">View All Leads</Button>
          </Link>
        }
      />

      {/* Market Quick Presets */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 py-3.5">
          <span className="mr-2 flex items-center gap-1.5 text-xs font-medium text-[#94A3B8]">
            <Globe className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
            Quick Market Presets:
          </span>
          {MARKET_PRESETS.map((m) =>
            m.sampleCities.slice(0, 2).map((sc) => (
              <button
                key={`${m.code}-${sc.city}`}
                type="button"
                onClick={() => applyMarketPreset(m.code, sc.city, sc.state)}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors ${
                  city === sc.city && countryCode === m.code
                    ? "border-blue-500/40 bg-blue-500/15 text-blue-300"
                    : "border-[#232836] bg-[#171B24] text-[#94A3B8] hover:text-white"
                }`}
              >
                {sc.city}, {m.code} ({m.currency})
              </button>
            ))
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTab("search")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium ${
                  tab === "search" ? "bg-blue-600/20 text-blue-300" : "text-[#94A3B8] hover:text-white"
                }`}
              >
                <Compass className="mr-1.5 inline h-3.5 w-3.5" />
                API / Map Discovery
              </button>
              <button
                type="button"
                onClick={() => setTab("csv")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium ${
                  tab === "csv" ? "bg-blue-600/20 text-blue-300" : "text-[#94A3B8] hover:text-white"
                }`}
              >
                <FileSpreadsheet className="mr-1.5 inline h-3.5 w-3.5" />
                CSV Import
              </button>
              <button
                type="button"
                onClick={() => setTab("manual")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium ${
                  tab === "manual" ? "bg-blue-600/20 text-blue-300" : "text-[#94A3B8] hover:text-white"
                }`}
              >
                <Plus className="mr-1.5 inline h-3.5 w-3.5" />
                Opt-In Lead Form
              </button>
            </div>
            <Badge variant={googlePlacesConfigured ? "emerald" : "accent"}>
              {googlePlacesConfigured
                ? "Google Places + Free OSM Ready"
                : "Free OpenStreetMap Active"}
            </Badge>
          </CardHeader>

          <CardContent className="space-y-4">
            {feedback ? (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  feedback.type === "ok"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                }`}
              >
                {feedback.text}
              </div>
            ) : null}

            {tab === "search" ? (
              <form onSubmit={handleRunSearch} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Country
                    </label>
                    <Input
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      State / Region
                    </label>
                    <Input
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      City
                    </label>
                    <Input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Target Industry
                    </label>
                    <Select
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                    >
                      {TARGET_INDUSTRIES.map((ind) => (
                        <option key={ind} value={ind}>
                          {ind}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Discovery Provider
                    </label>
                    <Select
                      value={provider}
                      onChange={(e) =>
                        setProvider(e.target.value as "auto" | "google_places" | "openstreetmap")
                      }
                    >
                      <option value="auto">
                        Auto (Google Places if keyed, else Free OpenStreetMap)
                      </option>
                      <option value="openstreetmap">
                        OpenStreetMap Overpass (100% Free Public API)
                      </option>
                      <option value="google_places">
                        Google Places API (Requires Key)
                      </option>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Website Filter
                    </label>
                    <Select
                      value={websiteFilter}
                      onChange={(e) =>
                        setWebsiteFilter(e.target.value as "any" | "has_website" | "no_website")
                      }
                    >
                      <option value="any">Any website status</option>
                      <option value="has_website">Website available (Redesign targets)</option>
                      <option value="no_website">No website listed (New build targets)</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Social Availability
                    </label>
                    <Select
                      value={socialFilter}
                      onChange={(e) =>
                        setSocialFilter(
                          e.target.value as "any" | "has_instagram" | "has_facebook" | "has_linkedin"
                        )
                      }
                    >
                      <option value="any">Any social presence</option>
                      <option value="has_instagram">Instagram available</option>
                      <option value="has_facebook">Facebook available</option>
                      <option value="has_linkedin">LinkedIn available</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Max Batch Size
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={40}
                      value={limit}
                      onChange={(e) => setLimit(Number(e.target.value))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Sub-category (Optional)
                    </label>
                    <Input
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="e.g., Luxury villas, Cosmetic dentistry"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Search Keywords (Optional)
                    </label>
                    <Input
                      value={keywords}
                      onChange={(e) => setKeywords(e.target.value)}
                      placeholder="e.g., implant, commercial, clinic"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <span className="text-xs text-[#64748B]">
                    Respects platform terms, deduplicates by domain/phone/place ID, and logs exact field provenance.
                  </span>
                  <Button type="submit" disabled={loading}>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    {loading ? "Discovering..." : "Run Compliant Discovery"}
                  </Button>
                </div>
              </form>
            ) : null}

            {tab === "csv" ? (
              <form onSubmit={handleCsvImport} className="space-y-4">
                <p className="text-xs text-[#94A3B8]">
                  Paste CSV rows with headers (`business_name`, `industry`, `country`, `state`, `city`, `website`, `email`, `phone`, `instagram`). Existing businesses are deduplicated automatically.
                </p>
                <Textarea
                  rows={8}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="font-mono text-xs"
                />
                <div className="flex justify-end">
                  <Button type="submit" disabled={loading}>
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    {loading ? "Importing..." : "Import & Deduplicate CSV"}
                  </Button>
                </div>
              </form>
            ) : null}

            {tab === "manual" ? (
              <form onSubmit={handleManualLead} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Business Name
                    </label>
                    <Input
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="e.g., Horizon Dental Care"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Decision Maker / Contact Name
                    </label>
                    <Input
                      value={manualContact}
                      onChange={(e) => setManualContact(e.target.value)}
                      placeholder="e.g., Dr. Ananya Verma"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Email
                    </label>
                    <Input
                      type="email"
                      value={manualEmail}
                      onChange={(e) => setManualEmail(e.target.value)}
                      placeholder="founder@business.com"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Phone / WhatsApp
                    </label>
                    <Input
                      value={manualPhone}
                      onChange={(e) => setManualPhone(e.target.value)}
                      placeholder="+91 98..."
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Official Website
                    </label>
                    <Input
                      value={manualWebsite}
                      onChange={(e) => setManualWebsite(e.target.value)}
                      placeholder="https://example.com"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                      Permission / Opt-in Type
                    </label>
                    <Select
                      value={manualConsent}
                      onChange={(e) =>
                        setManualConsent(e.target.value as "opted_in" | "callback_requested")
                      }
                    >
                      <option value="opted_in">Opted in via Lead Form</option>
                      <option value="callback_requested">Explicitly Requested Callback</option>
                    </Select>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" disabled={loading}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {loading ? "Saving..." : "Add Opt-In Lead"}
                  </Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>

        {/* Discovery History & Compliance */}
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-[#F3F5F8]">Recent Discovery Runs</h2>
              <p className="text-xs text-[#94A3B8]">Deduplication &amp; API quota log</p>
            </div>
            <Sparkles className="h-4 w-4 text-blue-400" aria-hidden="true" />
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {runs.slice(0, 8).map((r) => (
              <div key={r.id} className="space-y-1 px-5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-[#F3F5F8]">
                    {r.industry} · {r.city}
                  </span>
                  <Badge variant={r.provider === "google_places" ? "emerald" : "accent"}>
                    {r.provider}
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>
                    {r.deduplicatedCount} added / {r.discoveredCount} fetched
                  </span>
                  <span className="font-mono">{r.country}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
