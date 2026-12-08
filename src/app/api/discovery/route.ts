import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import {
  applyCandidateFilters,
  discoverViaGooglePlaces,
  discoverViaOpenStreetMap,
  parseCsvLeads,
} from "@/lib/services/discovery";

const DiscoveryRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("search"),
    provider: z.enum(["auto", "google_places", "openstreetmap"]).default("auto"),
    country: z.string().min(2),
    countryCode: z.string().min(2).max(3).default("IN"),
    state: z.string().optional(),
    city: z.string().min(2),
    industry: z.string().min(2),
    category: z.string().optional(),
    keywords: z.string().optional(),
    websiteFilter: z.enum(["any", "has_website", "no_website"]).default("any"),
    socialFilter: z
      .enum(["any", "has_instagram", "has_facebook", "has_linkedin"])
      .default("any"),
    limit: z.number().int().min(1).max(40).default(15),
    autoQueueResearch: z.boolean().default(true),
  }),
  z.object({
    mode: z.literal("csv"),
    csvText: z.string().min(10),
    country: z.string().default("India"),
    countryCode: z.string().default("IN"),
    industry: z.string().default("Local Service Businesses"),
  }),
]);

export async function GET() {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const repo = getRepo(user.organizationId);
  return NextResponse.json({ runs: repo.listDiscoveryRuns() });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = DiscoveryRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid discovery query.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const repo = getRepo(user.organizationId);

    if (parsed.data.mode === "csv") {
      const candidates = parseCsvLeads(parsed.data.csvText, {
        country: parsed.data.country,
        countryCode: parsed.data.countryCode,
        industry: parsed.data.industry,
      });
      if (!candidates.length) {
        return NextResponse.json(
          { error: "No valid business rows found in CSV. Include business_name column." },
          { status: 400 }
        );
      }
      const res = repo.ingestDiscoveredLeads(candidates, {
        provider: "csv_import",
        country: parsed.data.country,
        city: "CSV Import",
        industry: parsed.data.industry,
        actorUserId: user.id,
      });
      return NextResponse.json({
        providerUsed: "csv_import",
        discoveredTotal: candidates.length,
        insertedCount: res.insertedIds.length,
        duplicateCount: res.duplicateCount,
        runId: res.runId,
      });
    }

    const q = parsed.data;
    const gPlacesCreds = repo.getDecryptedProviderConfig("google_places");
    const googlePlacesKey =
      gPlacesCreds.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_PLACES_API_KEY;

    let providerUsed: "google_places" | "openstreetmap" = "openstreetmap";
    let result: { candidates: Awaited<ReturnType<typeof discoverViaOpenStreetMap>>["candidates"]; quotaUsed: number };
    let notice: string | undefined;

    if (q.provider === "google_places") {
      if (!googlePlacesKey) {
        return NextResponse.json(
          {
            error:
              "Google Places API key is not configured. Add it in Integrations or switch provider to Auto / OpenStreetMap (Free).",
          },
          { status: 400 }
        );
      }
      providerUsed = "google_places";
      result = await discoverViaGooglePlaces(q, googlePlacesKey);
    } else if (q.provider === "auto" && googlePlacesKey) {
      providerUsed = "google_places";
      result = await discoverViaGooglePlaces(q, googlePlacesKey);
    } else {
      providerUsed = "openstreetmap";
      result = await discoverViaOpenStreetMap(q);
      if (q.provider === "auto" && !googlePlacesKey) {
        notice =
          "Using free OpenStreetMap Nominatim + Overpass discovery (Google Places API key not configured).";
      }
    }

    const filtered = applyCandidateFilters(result.candidates, q);
    const ingested = repo.ingestDiscoveredLeads(filtered, {
      provider: providerUsed,
      country: q.country,
      state: q.state,
      city: q.city,
      industry: q.industry,
      keywords: q.keywords,
      filters: {
        websiteFilter: q.websiteFilter,
        socialFilter: q.socialFilter,
      },
      quotaUsed: result.quotaUsed,
      actorUserId: user.id,
    });

    if (q.autoQueueResearch) {
      for (const leadId of ingested.insertedIds.slice(0, 10)) {
        repo.enqueueJob("research_lead", { leadId });
      }
    }

    return NextResponse.json({
      providerUsed,
      notice,
      discoveredTotal: filtered.length,
      insertedCount: ingested.insertedIds.length,
      duplicateCount: ingested.duplicateCount,
      runId: ingested.runId,
      insertedIds: ingested.insertedIds,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lead discovery failed" },
      { status: 500 }
    );
  }
}
