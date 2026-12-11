import dns from "node:dns/promises";
import net from "node:net";
import type { SourcePlatform } from "@/types/event-import";

const MAX_REDIRECT_HOPS = 3;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 3_000_000; // 3 MB ceiling so bottom-of-body JSON-LD / __NEXT_DATA__ is preserved
const ALLOWED_PORTS = new Set(["", "80", "443"]);

const TRACKING_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "source",
  "trk",
  "lipi",
  "li_fat_id",
  "tk",
]);

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
  "169.254.169.254",
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((segment) => Number.parseInt(segment, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 ("this host")
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // TEST-NET / IETF protocol
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking 198.18.0.0/15
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & Reserved 224.0.0.0/4+
  return false;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const ipVersion = net.isIP(ip);

  if (ipVersion === 4) {
    return isPrivateOrReservedIpv4(ip);
  }

  if (ipVersion === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice("::ffff:".length);
      if (net.isIP(mapped) === 4) {
        return isPrivateOrReservedIpv4(mapped);
      }
      return true;
    }
    if (
      ip.startsWith("fc") ||
      ip.startsWith("fd") ||
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb") ||
      ip.startsWith("ff")
    ) {
      return true;
    }
    return false;
  }

  return true;
}

function isSuspiciousHostname(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host.endsWith(".localdomain")
  ) {
    return true;
  }

  if (!host.includes(".") && net.isIP(host) === 0) {
    return true;
  }

  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) {
    return true;
  }

  if (net.isIP(host) !== 0 && isPrivateOrReservedIp(host)) {
    return true;
  }

  return false;
}

export function detectSourcePlatform(urlString: string): SourcePlatform {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    if (
      host === "lu.ma" ||
      host.endsWith(".lu.ma") ||
      host === "luma.com" ||
      host.endsWith(".luma.com")
    ) {
      return "luma";
    }
    if (host === "linkedin.com" || host.endsWith(".linkedin.com") || host === "lnkd.in") {
      return "linkedin";
    }
    if (host === "meetup.com" || host.endsWith(".meetup.com")) {
      return "meetup";
    }
    if (host === "eventbrite.com" || host.includes(".eventbrite.")) {
      return "eventbrite";
    }
    return "website";
  } catch {
    return "website";
  }
}

/**
 * Produces a deterministic canonical URL for duplicate matching by lowercasing
 * protocol/host, stripping fragments, tracking query parameters, and trailing slashes.
 */
export function canonicalizeEventUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  parsed.hash = "";
  parsed.protocol = parsed.protocol.toLowerCase();
  parsed.hostname = parsed.hostname.toLowerCase();
  if (
    (parsed.protocol === "http:" && parsed.port === "80") ||
    (parsed.protocol === "https:" && parsed.port === "443")
  ) {
    parsed.port = "";
  }

  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lowerKey)) {
      return;
    }
    keptParams.push([key, value]);
  });
  keptParams.sort(([a], [b]) => a.localeCompare(b));

  parsed.search = "";
  for (const [k, v] of keptParams) {
    parsed.searchParams.append(k, v);
  }

  let pathname = parsed.pathname.replace(/\/+$/, "");
  if (!pathname) pathname = "/";
  parsed.pathname = pathname;

  const formatted = parsed.toString();
  return pathname === "/" && !parsed.search ? formatted.replace(/\/$/, "") : formatted;
}

/**
 * Validates URL syntax, scheme, credentials, port, hostname, and DNS resolution
 * against SSRF target restrictions.
 */
export async function validatePublicEventUrl(rawUrl: string): Promise<
  | { valid: true; url: URL; canonicalUrl: string }
  | { valid: false; reason: string }
> {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { valid: false, reason: "Please enter an event URL." };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length > 1000) {
    return { valid: false, reason: "Event URL must not exceed 1000 characters." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      reason: "Please enter a valid HTTP or HTTPS event URL.",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: "Only HTTP and HTTPS event URLs are supported.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: "URLs containing embedded credentials are not allowed.",
    };
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    return {
      valid: false,
      reason: "Custom non-web ports are not permitted.",
    };
  }

  if (isSuspiciousHostname(parsed.hostname)) {
    return {
      valid: false,
      reason:
        "Localhost, private IP addresses, and internal network hosts are not allowed.",
    };
  }

  if (net.isIP(parsed.hostname) === 0) {
    try {
      const addresses = await dns.lookup(parsed.hostname, { all: true });
      if (!addresses || addresses.length === 0) {
        return {
          valid: false,
          reason: "Unable to resolve the event domain name.",
        };
      }
      for (const entry of addresses) {
        if (isPrivateOrReservedIp(entry.address)) {
          return {
            valid: false,
            reason:
              "Event domain resolves to a restricted private or internal network address.",
          };
        }
      }
    } catch {
      return {
        valid: false,
        reason: "Unable to verify or resolve the provided event host.",
      };
    }
  }

  return {
    valid: true,
    url: parsed,
    canonicalUrl: canonicalizeEventUrl(parsed.toString()),
  };
}

export type SafeFetchResult =
  | {
      status: "ok";
      httpStatus: number;
      finalUrl: string;
      canonicalFinalUrl: string;
      html: string;
      contentType: string;
    }
  | {
      status: "restricted";
      finalUrl: string;
      canonicalFinalUrl: string;
      httpStatus?: number;
      reason: string;
    }
  | {
      status: "invalid";
      reason: string;
    }
  | {
      status: "error";
      httpStatus?: number;
      reason: string;
    };

function hasEmbeddedPublicEventMetadata(lowerHtml: string): boolean {
  return (
    (lowerHtml.includes("application/ld+json") &&
      (lowerHtml.includes('"@type":"event"') ||
        lowerHtml.includes('"@type": "event"') ||
        lowerHtml.includes('"@type":"educationevent"') ||
        lowerHtml.includes('"@type":"businessevent"'))) ||
    (lowerHtml.includes("__next_data__") && lowerHtml.includes('"start_at"')) ||
    lowerHtml.includes('property="og:title"') ||
    lowerHtml.includes("property='og:title'")
  );
}

function looksLikeAntiBotOrAuthWall(html: string, finalUrl: string): boolean {
  const lower = html.toLowerCase();
  const parsedUrl = (() => {
    try {
      return new URL(finalUrl);
    } catch {
      return null;
    }
  })();
  const host = parsedUrl?.hostname.toLowerCase() ?? "";
  const pathname = parsedUrl?.pathname.toLowerCase() ?? "";

  // Explicit login / authwall redirects must always be treated as restricted,
  // even if the login page itself exposes generic og:title or logo og:image tags.
  if (
    host.includes("linkedin.com") &&
    (pathname.startsWith("/uas/login") ||
      pathname.startsWith("/authwall") ||
      pathname.startsWith("/checkpoint") ||
      finalUrl.includes("session_redirect="))
  ) {
    return true;
  }

  // If the page already contains public Open Graph / JSON-LD / Next.js event metadata,
  // embedded bot-protection scripts (like Cloudflare beacons on Luma 200 OK pages) are NOT a gate.
  if (hasEmbeddedPublicEventMetadata(lower)) {
    return false;
  }

  if (
    lower.includes("<title>just a moment...</title>") ||
    lower.includes("cf-browser-verification") ||
    lower.includes('id="cf-challenge-running"') ||
    lower.includes("enable javascript and cookies to continue") ||
    lower.includes("verify you are human")
  ) {
    return true;
  }

  if (
    host.includes("linkedin.com") &&
    (lower.includes("sign in to view") || lower.includes("join linkedin"))
  ) {
    return true;
  }

  return false;
}

/**
 * Performs an SSRF-safe HTTP fetch with manual redirect verification, timeout,
 * Content-Type validation, streaming size ceiling, and anti-bot/authwall detection.
 */
export async function safeFetchPublicEventHtml(
  rawUrl: string
): Promise<SafeFetchResult> {
  const initialCheck = await validatePublicEventUrl(rawUrl);
  if (!initialCheck.valid) {
    return { status: "invalid", reason: initialCheck.reason };
  }

  let currentUrl = initialCheck.url;
  let currentCanonical = initialCheck.canonicalUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Accept:
            "text/html,application/xhtml+xml,application/ld+json;q=0.9,*/*;q=0.5",
          "Accept-Language": "en-US,en;q=0.9",
          "User-Agent":
            "CommunitySkillsHub-EventImporter/1.0 (+https://community-skills-hub.vercel.app)",
        },
        cache: "no-store",
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "TimeoutError"
          ? "The event page took too long to respond. Please enter event details manually."
          : "Could not connect to the event page. Please verify the URL or enter details manually.";
      return { status: "error", reason: msg };
    }

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get("location")
    ) {
      if (hop === MAX_REDIRECT_HOPS) {
        return {
          status: "error",
          httpStatus: response.status,
          reason: "The event link redirected too many times.",
        };
      }

      const rawLocation = response.headers.get("location")!;
      let nextUrlString: string;
      try {
        nextUrlString = new URL(rawLocation, currentUrl).toString();
      } catch {
        return {
          status: "invalid",
          reason: "The event URL redirected to an invalid address.",
        };
      }

      const nextCheck = await validatePublicEventUrl(nextUrlString);
      if (!nextCheck.valid) {
        return {
          status: "invalid",
          reason: `Blocked unsafe redirect destination: ${nextCheck.reason}`,
        };
      }

      currentUrl = nextCheck.url;
      currentCanonical = nextCheck.canonicalUrl;
      continue;
    }

    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 429 ||
      response.status === 999
    ) {
      return {
        status: "restricted",
        finalUrl: currentUrl.toString(),
        canonicalFinalUrl: currentCanonical,
        httpStatus: response.status,
        reason: `This platform restricted automated reading (HTTP ${response.status}). You can still submit the event by entering the details manually below.`,
      };
    }

    if (!response.ok) {
      return {
        status: "error",
        httpStatus: response.status,
        reason: `The event page returned HTTP ${response.status}. Please verify the URL or fill in details manually.`,
      };
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml") &&
      !contentType.includes("application/ld+json")
    ) {
      return {
        status: "invalid",
        reason:
          "Unsupported response type. Please provide a public web event page URL.",
      };
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredBytes = Number.parseInt(contentLengthHeader, 10);
      if (!Number.isNaN(declaredBytes) && declaredBytes > MAX_HTML_BYTES) {
        return {
          status: "error",
          httpStatus: response.status,
          reason: "The event page exceeds the maximum 3 MB size limit.",
        };
      }
    }

    let html = "";
    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: false });
      let receivedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          receivedBytes += value.byteLength;
          if (receivedBytes > MAX_HTML_BYTES) {
            await reader.cancel().catch(() => null);
            break;
          }
          html += decoder.decode(value, { stream: true });
        }
      }
      html += decoder.decode();
    } else {
      html = (await response.text()).slice(0, MAX_HTML_BYTES);
    }

    if (looksLikeAntiBotOrAuthWall(html, currentUrl.toString())) {
      return {
        status: "restricted",
        finalUrl: initialCheck.url.toString(),
        canonicalFinalUrl: initialCheck.canonicalUrl,
        httpStatus: response.status,
        reason:
          "This platform displayed an authentication wall or anti-bot gate (e.g. login redirect). No bypass was attempted — please enter the event details manually below.",
      };
    }

    return {
      status: "ok",
      httpStatus: response.status,
      finalUrl: currentUrl.toString(),
      canonicalFinalUrl: currentCanonical,
      html,
      contentType,
    };
  }

  return {
    status: "error",
    reason: "Unable to complete event page retrieval.",
  };
}
