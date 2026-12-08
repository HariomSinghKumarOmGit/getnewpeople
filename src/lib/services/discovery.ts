import {
  normalizeBusinessFingerprint,
  normalizeDomain,
  normalizePhone,
  normalizeWebsiteUrl,
} from "@/lib/services/dedup";
import { MARKET_PRESETS } from "@/types/agencyos";

export interface DiscoveryQuery {
  provider: "auto" | "google_places" | "openstreetmap";
  country: string;
  countryCode: string;
  state?: string;
  city: string;
  industry: string;
  category?: string;
  keywords?: string;
  websiteFilter?: "any" | "has_website" | "no_website";
  socialFilter?: "any" | "has_instagram" | "has_facebook" | "has_linkedin";
  limit?: number;
}

export interface DiscoveredBusinessCandidate {
  externalPlaceId: string | null;
  businessName: string;
  industry: string;
  category: string | null;
  country: string;
  countryCode: string;
  state: string | null;
  city: string;
  address: string | null;
  websiteUrl: string | null;
  normalizedDomain: string | null;
  googleMapsUrl: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  linkedinUrl: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  email: string | null;
  rating: number | null;
  reviewCount: number;
  businessStatus: string;
  sourceProvider: "google_places" | "openstreetmap" | "csv_import";
  fieldSources: Record<string, string>;
}

const OSM_INDUSTRY_TAGS: Record<string, Array<[string, string]>> = {
  "Real Estate Agencies": [["office", "estate_agent"]],
  "Dental Clinics": [["amenity", "dentist"], ["healthcare", "dentist"]],
  "Hospitals & Clinics": [["amenity", "clinic"], ["amenity", "hospital"], ["healthcare", "clinic"]],
  "Restaurants & Cafes": [["amenity", "restaurant"], ["amenity", "cafe"]],
  "Gyms & Fitness Studios": [["leisure", "fitness_centre"], ["sport", "fitness"]],
  "Hotels & Resorts": [["tourism", "hotel"], ["tourism", "resort"]],
  "Educational Institutions": [["amenity", "school"], ["amenity", "college"], ["amenity", "university"]],
  "Interior Designers": [["office", "architect"], ["shop", "interior_decoration"], ["craft", "interior_designer"]],
  "Construction Companies": [["office", "construction_company"], ["company", "construction"]],
  "Local Service Businesses": [["shop", "car_repair"], ["craft", "plumber"], ["craft", "electrician"], ["shop", "beauty"]],
  "E-commerce Brands": [["office", "company"], ["shop", "boutique"]],
};

function getOsmUserAgent(): string {
  return process.env.OSM_USER_AGENT || "AgencyOS/1.0 (+https://github.com/agencyos/local)";
}

export async function discoverViaGooglePlaces(
  query: DiscoveryQuery,
  apiKey: string
): Promise<{ candidates: DiscoveredBusinessCandidate[]; quotaUsed: number }> {
  const textQuery = [
    query.keywords,
    query.category || query.industry,
    "in",
    query.city,
    query.state,
    query.country,
  ]
    .filter(Boolean)
    .join(" ");

  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.internationalPhoneNumber,places.websiteUri,places.googleMapsUri,places.rating,places.userRatingCount,places.primaryTypeDisplayName,places.businessStatus",
    },
    body: JSON.stringify({
      textQuery,
      pageSize: Math.min(20, query.limit || 15),
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Places API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    places?: Array<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      internationalPhoneNumber?: string;
      websiteUri?: string;
      googleMapsUri?: string;
      rating?: number;
      userRatingCount?: number;
      primaryTypeDisplayName?: { text?: string };
      businessStatus?: string;
    }>;
  };

  const candidates: DiscoveredBusinessCandidate[] = (data.places || [])
    .filter((p) => p.displayName?.text)
    .map((p) => {
      const websiteUrl = normalizeWebsiteUrl(p.websiteUri);
      const phone = p.internationalPhoneNumber || null;
      return {
        externalPlaceId: p.id ? `gplace:${p.id}` : null,
        businessName: p.displayName!.text!,
        industry: query.industry,
        category: p.primaryTypeDisplayName?.text || query.category || query.industry,
        country: query.country,
        countryCode: query.countryCode,
        state: query.state || null,
        city: query.city,
        address: p.formattedAddress || null,
        websiteUrl,
        normalizedDomain: normalizeDomain(websiteUrl),
        googleMapsUrl: p.googleMapsUri || null,
        instagramUrl: null,
        facebookUrl: null,
        linkedinUrl: null,
        phone,
        normalizedPhone: normalizePhone(phone),
        email: null,
        rating: typeof p.rating === "number" ? p.rating : null,
        reviewCount: p.userRatingCount || 0,
        businessStatus: (p.businessStatus || "operational").toLowerCase(),
        sourceProvider: "google_places",
        fieldSources: {
          business_name: "google_places",
          address: p.formattedAddress ? "google_places" : "not_available",
          phone: phone ? "google_places" : "not_available",
          website_url: websiteUrl ? "google_places" : "not_available",
          google_maps_url: p.googleMapsUri ? "google_places" : "not_available",
        },
      };
    });

  return { candidates, quotaUsed: 1 };
}

export async function discoverViaOpenStreetMap(
  query: DiscoveryQuery
): Promise<{ candidates: DiscoveredBusinessCandidate[]; quotaUsed: number }> {
  const geoQuery = [query.city, query.state, query.country].filter(Boolean).join(", ");
  const nominatimUrl = new URL("https://nominatim.openstreetmap.org/search");
  nominatimUrl.searchParams.set("q", geoQuery);
  nominatimUrl.searchParams.set("format", "json");
  nominatimUrl.searchParams.set("limit", "1");

  const geoRes = await fetch(nominatimUrl.toString(), {
    headers: { "User-Agent": getOsmUserAgent(), Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (!geoRes.ok) {
    throw new Error(`OpenStreetMap Nominatim failed (${geoRes.status})`);
  }

  const geoItems = (await geoRes.json()) as Array<{
    boundingbox?: [string, string, string, string];
    display_name?: string;
  }>;

  if (!geoItems.length || !geoItems[0].boundingbox) {
    throw new Error(`Could not geocode "${geoQuery}" via OpenStreetMap Nominatim.`);
  }

  // Nominatim returns [south, north, west, east]; Overpass expects (south, west, north, east)
  const [south, north, west, east] = geoItems[0].boundingbox.map(Number);
  const padLat = Math.min(0.18, Math.max(0.05, (north - south) / 2));
  const padLon = Math.min(0.18, Math.max(0.05, (east - west) / 2));
  const centerLat = (south + north) / 2;
  const centerLon = (west + east) / 2;
  const bbox = `${(centerLat - padLat).toFixed(4)},${(centerLon - padLon).toFixed(4)},${(centerLat + padLat).toFixed(4)},${(centerLon + padLon).toFixed(4)}`;

  const tagPairs = OSM_INDUSTRY_TAGS[query.industry] || [["office", "company"]];
  const unionClauses = tagPairs
    .map(
      ([k, v]) =>
        `node["${k}"="${v}"]["name"](${bbox});way["${k}"="${v}"]["name"](${bbox});`
    )
    .join("");

  const maxLimit = Math.min(40, query.limit || 20);
  const overpassQuery = `[out:json][timeout:18];(${unionClauses});out center ${maxLimit};`;

  const overpassRes = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "User-Agent": getOsmUserAgent(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: `data=${encodeURIComponent(overpassQuery)}`,
    signal: AbortSignal.timeout(20000),
  });

  if (!overpassRes.ok) {
    throw new Error(`OpenStreetMap Overpass API failed (${overpassRes.status})`);
  }

  const osmJson = (await overpassRes.json()) as {
    elements?: Array<{
      type: string;
      id: number;
      lat?: number;
      lon?: number;
      center?: { lat: number; lon: number };
      tags?: Record<string, string>;
    }>;
  };

  const candidates: DiscoveredBusinessCandidate[] = [];
  const keywordNeedle = (query.keywords || "").trim().toLowerCase();

  for (const el of osmJson.elements || []) {
    const tags = el.tags || {};
    const name = tags.name?.trim();
    if (!name) continue;
    if (keywordNeedle) {
      const hay = `${name} ${tags.description || ""} ${tags["addr:street"] || ""}`.toLowerCase();
      if (!hay.includes(keywordNeedle)) continue;
    }

    const rawWebsite = tags.website || tags["contact:website"] || tags.url || null;
    const websiteUrl = normalizeWebsiteUrl(rawWebsite);
    const rawPhone = tags.phone || tags["contact:phone"] || tags["contact:mobile"] || null;
    const rawEmail = tags.email || tags["contact:email"] || null;
    const instagramRaw = tags["contact:instagram"] || tags.instagram || null;
    const facebookRaw = tags["contact:facebook"] || tags.facebook || null;

    const instagramUrl = instagramRaw
      ? instagramRaw.startsWith("http")
        ? instagramRaw
        : `https://instagram.com/${instagramRaw.replace(/^@/, "")}`
      : null;
    const facebookUrl = facebookRaw
      ? facebookRaw.startsWith("http")
        ? facebookRaw
        : `https://facebook.com/${facebookRaw}`
      : null;

    const addressParts = [
      tags["addr:housenumber"],
      tags["addr:street"],
      tags["addr:suburb"] || tags["addr:neighbourhood"],
      tags["addr:city"] || query.city,
      tags["addr:postcode"],
    ].filter(Boolean);

    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;

    candidates.push({
      externalPlaceId: `osm:${el.type}:${el.id}`,
      businessName: name,
      industry: query.industry,
      category: query.category || tags.amenity || tags.office || tags.shop || query.industry,
      country: query.country,
      countryCode: query.countryCode,
      state: query.state || tags["addr:state"] || null,
      city: tags["addr:city"] || query.city,
      address: addressParts.length ? addressParts.join(", ") : `${query.city}, ${query.country}`,
      websiteUrl,
      normalizedDomain: normalizeDomain(websiteUrl),
      googleMapsUrl: lat && lon ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}` : null,
      instagramUrl,
      facebookUrl,
      linkedinUrl: null,
      phone: rawPhone,
      normalizedPhone: normalizePhone(rawPhone),
      email: rawEmail ? rawEmail.trim().toLowerCase() : null,
      rating: null,
      reviewCount: 0,
      businessStatus: "operational",
      sourceProvider: "openstreetmap",
      fieldSources: {
        business_name: "openstreetmap",
        address: addressParts.length ? "openstreetmap" : "city_query",
        phone: rawPhone ? "openstreetmap" : "not_available",
        email: rawEmail ? "openstreetmap" : "not_available",
        website_url: websiteUrl ? "openstreetmap" : "not_available",
        instagram_url: instagramUrl ? "openstreetmap" : "not_available",
      },
    });
  }

  return { candidates, quotaUsed: 1 };
}

export function applyCandidateFilters(
  candidates: DiscoveredBusinessCandidate[],
  query: DiscoveryQuery
): DiscoveredBusinessCandidate[] {
  return candidates.filter((c) => {
    if (query.websiteFilter === "has_website" && !c.websiteUrl) return false;
    if (query.websiteFilter === "no_website" && c.websiteUrl) return false;
    if (query.socialFilter === "has_instagram" && !c.instagramUrl) return false;
    if (query.socialFilter === "has_facebook" && !c.facebookUrl) return false;
    if (query.socialFilter === "has_linkedin" && !c.linkedinUrl) return false;
    return true;
  });
}

export function parseCsvLeads(
  csvText: string,
  defaults: { country?: string; countryCode?: string; industry?: string }
): DiscoveredBusinessCandidate[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const results: DiscoveredBusinessCandidate[] = [];

  for (let i = 1; i < lines.length; i++) {
    const vals = splitRow(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] || "";
    });

    const businessName = row.business_name || row.name || row.company || "";
    if (!businessName) continue;

    const websiteUrl = normalizeWebsiteUrl(row.website || row.website_url);
    const phone = row.phone || row.phone_number || null;
    const email = row.email || row.business_email || null;
    const country = row.country || defaults.country || "India";
    const preset = MARKET_PRESETS.find((m) => m.country.toLowerCase() === country.toLowerCase());

    results.push({
      externalPlaceId: null,
      businessName,
      industry: row.industry || defaults.industry || "Local Service Businesses",
      category: row.category || row.industry || null,
      country,
      countryCode: row.country_code || preset?.code || defaults.countryCode || "IN",
      state: row.state || null,
      city: row.city || "Unknown",
      address: row.address || null,
      websiteUrl,
      normalizedDomain: normalizeDomain(websiteUrl),
      googleMapsUrl: row.google_maps_url || null,
      instagramUrl: row.instagram_url || row.instagram || null,
      facebookUrl: row.facebook_url || row.facebook || null,
      linkedinUrl: row.linkedin_url || row.linkedin || null,
      phone,
      normalizedPhone: normalizePhone(phone),
      email: email ? email.toLowerCase() : null,
      rating: row.rating ? Number(row.rating) || null : null,
      reviewCount: row.review_count ? Number(row.review_count) || 0 : 0,
      businessStatus: "operational",
      sourceProvider: "csv_import",
      fieldSources: {
        business_name: "csv_import",
        email: email ? "csv_import" : "not_available",
        phone: phone ? "csv_import" : "not_available",
        website_url: websiteUrl ? "csv_import" : "not_available",
      },
    });
  }

  return results;
}

export interface DedupComparable {
  externalPlaceId?: string | null;
  normalizedDomain?: string | null;
  normalizedPhone?: string | null;
  businessName: string;
  city: string;
}

export function deduplicateCandidates<T extends DedupComparable, E extends DedupComparable = T>(
  incoming: T[],
  existing: E[]
): { unique: T[]; duplicateCount: number } {
  const seenPlaces = new Set<string>();
  const seenDomains = new Set<string>();
  const seenPhones = new Set<string>();
  const seenNames = new Set<string>();

  for (const item of existing) {
    if (item.externalPlaceId) seenPlaces.add(item.externalPlaceId);
    if (item.normalizedDomain) seenDomains.add(item.normalizedDomain);
    if (item.normalizedPhone) seenPhones.add(item.normalizedPhone);
    seenNames.add(normalizeBusinessFingerprint(item.businessName, item.city));
  }

  const unique: T[] = [];
  let duplicateCount = 0;

  for (const item of incoming) {
    const fp = normalizeBusinessFingerprint(item.businessName, item.city);
    const isDup =
      (item.externalPlaceId && seenPlaces.has(item.externalPlaceId)) ||
      (item.normalizedDomain && seenDomains.has(item.normalizedDomain)) ||
      (item.normalizedPhone && seenPhones.has(item.normalizedPhone)) ||
      seenNames.has(fp);

    if (isDup) {
      duplicateCount++;
      continue;
    }

    if (item.externalPlaceId) seenPlaces.add(item.externalPlaceId);
    if (item.normalizedDomain) seenDomains.add(item.normalizedDomain);
    if (item.normalizedPhone) seenPhones.add(item.normalizedPhone);
    seenNames.add(fp);
    unique.push(item);
  }

  return { unique, duplicateCount };
}
