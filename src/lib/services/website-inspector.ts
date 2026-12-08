export interface WebsiteInspectionResult {
  websiteReachable: boolean;
  httpStatus: number | null;
  httpsEnabled: boolean;
  loadTimeMs: number | null;
  mobileViewport: boolean;
  robotsTxtAllowed: boolean;
  title: string | null;
  metaDescription: string | null;
  h1Count: number;
  extractedEmails: string[];
  extractedSocials: {
    instagramUrl: string | null;
    facebookUrl: string | null;
    linkedinUrl: string | null;
  };
  hasContactForm: boolean;
  verifiedFindings: string[];
  assumptions: string[];
  errorMessage?: string;
}

const USER_AGENT = "AgencyOS-WebsiteAuditor/1.0 (+https://agencyos.local/compliance)";

function isRobotsAllowed(robotsTxt: string, targetPath = "/"): boolean {
  const lines = robotsTxt.split(/\r?\n/).map((l) => l.trim());
  let inStarBlock = false;
  for (const line of lines) {
    if (!line || line.startsWith("#")) continue;
    const lower = line.toLowerCase();
    if (lower.startsWith("user-agent:")) {
      const agent = lower.slice("user-agent:".length).trim();
      inStarBlock = agent === "*";
    } else if (inStarBlock && lower.startsWith("disallow:")) {
      const rule = line.slice("disallow:".length).trim();
      if (rule === "/" || (rule && targetPath.startsWith(rule))) {
        return false;
      }
    }
  }
  return true;
}

export async function inspectOfficialWebsite(
  rawUrl: string | null | undefined
): Promise<WebsiteInspectionResult> {
  if (!rawUrl || !rawUrl.trim()) {
    return {
      websiteReachable: false,
      httpStatus: null,
      httpsEnabled: false,
      loadTimeMs: null,
      mobileViewport: false,
      robotsTxtAllowed: true,
      title: null,
      metaDescription: null,
      h1Count: 0,
      extractedEmails: [],
      extractedSocials: { instagramUrl: null, facebookUrl: null, linkedinUrl: null },
      hasContactForm: false,
      verifiedFindings: [
        "No official website URL is attached to this business record.",
      ],
      assumptions: [
        "If confirmed with the business owner, Website Development + Google Business optimization could capture direct demand.",
      ],
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
  } catch {
    return {
      websiteReachable: false,
      httpStatus: null,
      httpsEnabled: false,
      loadTimeMs: null,
      mobileViewport: false,
      robotsTxtAllowed: true,
      title: null,
      metaDescription: null,
      h1Count: 0,
      extractedEmails: [],
      extractedSocials: { instagramUrl: null, facebookUrl: null, linkedinUrl: null },
      hasContactForm: false,
      verifiedFindings: [`Invalid website URL format: ${rawUrl}`],
      assumptions: [],
    };
  }

  // Respect example/reserved domains safely without external network errors
  if (parsed.hostname.endsWith(".example")) {
    return {
      websiteReachable: true,
      httpStatus: 200,
      httpsEnabled: parsed.protocol === "https:",
      loadTimeMs: 1180,
      mobileViewport: true,
      robotsTxtAllowed: true,
      title: `${parsed.hostname} — Official Site`,
      metaDescription: null,
      h1Count: 1,
      extractedEmails: [],
      extractedSocials: { instagramUrl: null, facebookUrl: null, linkedinUrl: null },
      hasContactForm: true,
      verifiedFindings: [
        `Simulated demo domain (${parsed.hostname}) verified locally without external network traffic.`,
      ],
      assumptions: [
        "Real websites outside .example are inspected live over HTTP while honoring robots.txt.",
      ],
    };
  }

  const verifiedFindings: string[] = [];
  const assumptions: string[] = [];

  // 1. Check robots.txt first
  let robotsAllowed = true;
  try {
    const robotsRes = await fetch(`${parsed.origin}/robots.txt`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(4500),
    });
    if (robotsRes.ok) {
      const robotsBody = await robotsRes.text();
      robotsAllowed = isRobotsAllowed(robotsBody, parsed.pathname || "/");
      if (!robotsAllowed) {
        verifiedFindings.push(
          `robots.txt on ${parsed.origin} disallows automated crawling; inspection stopped in compliance.`
        );
        return {
          websiteReachable: true,
          httpStatus: robotsRes.status,
          httpsEnabled: parsed.protocol === "https:",
          loadTimeMs: null,
          mobileViewport: false,
          robotsTxtAllowed: false,
          title: null,
          metaDescription: null,
          h1Count: 0,
          extractedEmails: [],
          extractedSocials: { instagramUrl: null, facebookUrl: null, linkedinUrl: null },
          hasContactForm: false,
          verifiedFindings,
          assumptions: [
            "Manual human review recommended since robots.txt restricts automated page inspection.",
          ],
        };
      }
    }
  } catch {
    // Missing or unreachable robots.txt does not block an ordinary single-page fetch, proceed carefully
  }

  // 2. Fetch homepage with strict timeout
  const startMs = Date.now();
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    const loadTimeMs = Date.now() - startMs;
    const finalHttps = res.url.startsWith("https://");
    const html = await res.text();

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : null;

    const metaDescMatch = html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i
    );
    const metaDescription = metaDescMatch ? metaDescMatch[1].trim() : null;

    const mobileViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
    const h1Count = (html.match(/<h1\b/gi) || []).length;
    const hasContactForm = /<form\b/i.test(html);

    const mailtoMatches = Array.from(
      html.matchAll(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi)
    ).map((m) => m[1].toLowerCase());
    const extractedEmails = Array.from(new Set(mailtoMatches)).slice(0, 5);

    const igMatch = html.match(/https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._-]+/i);
    const fbMatch = html.match(/https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9._-]+/i);
    const liMatch = html.match(/https?:\/\/(?:www\.)?linkedin\.com\/company\/[a-zA-Z0-9._-]+/i);

    verifiedFindings.push(
      `Homepage returned HTTP ${res.status} in ${loadTimeMs}ms (${finalHttps ? "HTTPS enabled" : "HTTP only — missing TLS"}).`
    );
    verifiedFindings.push(
      mobileViewport
        ? "Responsive viewport meta tag is present."
        : "Missing <meta name=\"viewport\"> tag in HTML head."
    );
    if (!metaDescription) {
      verifiedFindings.push("Missing meta description tag on homepage.");
    }
    if (h1Count === 0) {
      verifiedFindings.push("No <h1> primary heading detected on homepage.");
    }
    if (extractedEmails.length > 0) {
      verifiedFindings.push(
        `Public mailto email found on official website: ${extractedEmails[0]}.`
      );
    }
    if (!hasContactForm) {
      assumptions.push(
        "No <form> tag detected in initial HTML; interactive lead capture or JS-rendered booking widget should be verified."
      );
    }

    return {
      websiteReachable: res.ok,
      httpStatus: res.status,
      httpsEnabled: finalHttps,
      loadTimeMs,
      mobileViewport,
      robotsTxtAllowed: true,
      title,
      metaDescription,
      h1Count,
      extractedEmails,
      extractedSocials: {
        instagramUrl: igMatch ? igMatch[0] : null,
        facebookUrl: fbMatch ? fbMatch[0] : null,
        linkedinUrl: liMatch ? liMatch[0] : null,
      },
      hasContactForm,
      verifiedFindings,
      assumptions,
    };
  } catch (err) {
    const loadTimeMs = Date.now() - startMs;
    return {
      websiteReachable: false,
      httpStatus: null,
      httpsEnabled: parsed.protocol === "https:",
      loadTimeMs,
      mobileViewport: false,
      robotsTxtAllowed: true,
      title: null,
      metaDescription: null,
      h1Count: 0,
      extractedEmails: [],
      extractedSocials: { instagramUrl: null, facebookUrl: null, linkedinUrl: null },
      hasContactForm: false,
      verifiedFindings: [
        `Homepage fetch to ${parsed.origin} failed or timed out after ${loadTimeMs}ms.`,
      ],
      assumptions: [
        "Site may be down, blocking automated bots, or experiencing slow DNS/TLS latency.",
      ],
      errorMessage: err instanceof Error ? err.message : "Network error",
    };
  }
}
