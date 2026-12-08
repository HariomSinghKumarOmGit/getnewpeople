import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { normalizeDomain, normalizePhone, normalizeWebsiteUrl } from "@/lib/services/dedup";
import { MARKET_PRESETS } from "@/types/agencyos";

const CreateLeadSchema = z.object({
  businessName: z.string().min(2),
  industry: z.string().min(2),
  country: z.string().min(2).default("India"),
  countryCode: z.string().min(2).max(3).default("IN"),
  state: z.string().optional(),
  city: z.string().min(2),
  address: z.string().optional(),
  websiteUrl: z.string().optional(),
  instagramUrl: z.string().optional(),
  facebookUrl: z.string().optional(),
  linkedinUrl: z.string().optional(),
  contactName: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  consentStatus: z
    .enum(["unknown", "permitted_b2b", "opted_in", "callback_requested"])
    .default("opted_in"),
  estimatedDealValue: z.number().nonnegative().optional(),
});

export async function GET(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const repo = getRepo(user.organizationId);
  const leads = repo.listLeads({
    search: searchParams.get("search") || undefined,
    stage: searchParams.get("stage") || undefined,
    industry: searchParams.get("industry") || undefined,
    countryCode: searchParams.get("countryCode") || undefined,
    tier: searchParams.get("tier") || undefined,
    includeDemo: searchParams.get("includeDemo") !== "false",
  });

  if (searchParams.get("format") === "csv") {
    const esc = (v: string | number | null | undefined) => {
      const str = v === null || v === undefined ? "" : String(v);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const header = [
      "ID",
      "Business Name",
      "Industry",
      "Country",
      "City",
      "Website",
      "Email",
      "Phone",
      "Instagram",
      "Score",
      "Priority Tier",
      "Consent Status",
      "Pipeline Stage",
      "Currency",
      "Estimated Value",
      "Source",
      "Demo Record",
    ].join(",");
    const rows = leads.map((l) =>
      [
        l.id,
        l.businessName,
        l.industry,
        l.country,
        l.city,
        l.websiteUrl,
        l.primaryContact?.email,
        l.primaryContact?.phone,
        l.instagramUrl,
        l.latestScore?.totalScore ?? "",
        l.latestScore?.priorityTier ?? "",
        l.consentStatus,
        l.pipelineStage,
        l.marketCurrency,
        l.estimatedDealValue,
        l.sourceProvider,
        l.isDemo ? "YES" : "NO",
      ]
        .map(esc)
        .join(",")
    );
    return new NextResponse([header, ...rows].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="agencyos-leads-export.csv"',
      },
    });
  }

  return NextResponse.json({ leads });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = CreateLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid lead data.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const websiteUrl = normalizeWebsiteUrl(d.websiteUrl);
    const preset = MARKET_PRESETS.find((m) => m.code === d.countryCode);
    const repo = getRepo(user.organizationId);

    const res = repo.ingestDiscoveredLeads(
      [
        {
          externalPlaceId: null,
          businessName: d.businessName,
          industry: d.industry,
          category: d.industry,
          country: d.country || preset?.country || "India",
          countryCode: d.countryCode,
          state: d.state || null,
          city: d.city,
          address: d.address || null,
          websiteUrl,
          normalizedDomain: normalizeDomain(websiteUrl),
          googleMapsUrl: null,
          instagramUrl: d.instagramUrl || null,
          facebookUrl: d.facebookUrl || null,
          linkedinUrl: d.linkedinUrl || null,
          phone: d.phone || null,
          normalizedPhone: normalizePhone(d.phone),
          email: d.email ? d.email.toLowerCase() : null,
          rating: null,
          reviewCount: 0,
          businessStatus: "operational",
          sourceProvider: "csv_import",
          fieldSources: {
            business_name: "opt_in_form",
            email: d.email ? "opt_in_form" : "not_available",
            phone: d.phone ? "opt_in_form" : "not_available",
            website_url: websiteUrl ? "opt_in_form" : "not_available",
          },
        },
      ],
      {
        provider: "opt_in_form",
        country: d.country,
        state: d.state,
        city: d.city,
        industry: d.industry,
        actorUserId: user.id,
        consentStatus: d.consentStatus,
        contactName: d.contactName || null,
        estimatedDealValue: d.estimatedDealValue,
      }
    );

    if (res.insertedIds.length === 0) {
      return NextResponse.json(
        { error: "Duplicate lead detected (matching website domain, phone, or business in city)." },
        { status: 409 }
      );
    }

    const detail = repo.getLeadDetail(res.insertedIds[0]);
    return NextResponse.json({ lead: detail?.lead, runId: res.runId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create lead" },
      { status: 500 }
    );
  }
}
