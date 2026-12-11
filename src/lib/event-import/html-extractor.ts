import type { EventType } from "@/types/event";

export interface StructuredHtmlExtraction {
  title: string | null;
  description: string | null;
  start_at: string | null;
  end_at: string | null;
  start_at_date_only: boolean;
  end_at_date_only: boolean;
  timezone: string | null;
  location: string | null;
  city: string | null;
  event_type: EventType | null;
  category: string | null;
  organizer_name: string | null;
  registration_url: string | null;
  registration_url_explicit: boolean;
  online_meeting_url: string | null;
  poster_url: string | null;
  canonical_url: string | null;
  readable_text: string;
  used_json_ld: boolean;
  used_open_graph: boolean;
  has_next_data: boolean;
}

const NAMED_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&ndash;": "-",
  "&mdash;": "—",
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(
      /&(amp|lt|gt|quot|apos|nbsp|ndash|mdash|#39|#x27);/gi,
      (match) => NAMED_ENTITIES[match.toLowerCase()] ?? match
    )
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isNaN(code) || code < 32 || code > 0x10ffff
        ? ""
        : String.fromCodePoint(code);
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isNaN(code) || code < 32 || code > 0x10ffff
        ? ""
        : String.fromCodePoint(code);
    });
}

function cleanText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null;
  const decoded = decodeHtmlEntities(raw.replace(/<[^>]+>/g, " "));
  const normalized = decoded
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLen);
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tag)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = decodeHtmlEntities(val.trim());
  }
  return attrs;
}

function resolveSafeHttpUrl(
  candidate: unknown,
  baseUrl: string,
  maxLen = 1000
): string | null {
  if (typeof candidate !== "string" || !candidate.trim()) return null;
  try {
    const resolved = new URL(candidate.trim(), baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    const serialized = resolved.toString();
    return serialized.length <= maxLen ? serialized : null;
  } catch {
    return null;
  }
}

function normalizeIsoTimestamp(raw: unknown): {
  iso: string | null;
  dateOnly: boolean;
} {
  if (typeof raw !== "string" || !raw.trim()) {
    return { iso: null, dateOnly: false };
  }
  const trimmed = raw.trim();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    return { iso: null, dateOnly: false };
  }
  return { iso: new Date(parsedMs).toISOString(), dateOnly };
}

function extractIanaTimeZoneFromEmbeddedJson(html: string): string | null {
  const nextMatch = html.match(
    /<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!nextMatch?.[1]) return null;
  const tzMatch = nextMatch[1].match(
    /"timezone"\s*:\s*"([A-Za-z_]+\/[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)?)"/
  );
  return tzMatch?.[1] ? tzMatch[1] : null;
}

function extractTimezoneFromIso(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const offsetMatch = raw.trim().match(/([+-]\d{2}:?\d{2}|Z)$/i);
  if (offsetMatch) {
    return offsetMatch[1].toUpperCase() === "Z"
      ? "UTC"
      : `UTC${offsetMatch[1]}`;
  }
  return null;
}

function collectJsonLdEventObjects(
  node: unknown,
  out: Array<Record<string, unknown>>
) {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdEventObjects(item, out);
    }
    return;
  }
  if (typeof node !== "object") return;
  const obj = node as Record<string, unknown>;
  const rawType = obj["@type"];
  const typeList = Array.isArray(rawType) ? rawType : [rawType];
  const isEventType = typeList.some(
    (t) =>
      typeof t === "string" &&
      (/(^|:)event$/i.test(t) || t.toLowerCase().endsWith("event"))
  );
  if (isEventType) {
    out.push(obj);
  }
  if (obj["@graph"]) {
    collectJsonLdEventObjects(obj["@graph"], out);
  }
}

function parseJsonLdEvents(html: string): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = [];
  const scriptRegex =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      collectJsonLdEventObjects(parsed, results);
    } catch {
      // Ignore malformed JSON-LD script blocks safely
    }
  }
  return results;
}

function extractProseMirrorText(node: unknown, depth = 0): string {
  if (!node || depth > 20) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) {
    return node.map((item) => extractProseMirrorText(item, depth + 1)).join("");
  }
  if (typeof node !== "object") return "";
  const obj = node as Record<string, unknown>;
  const type = typeof obj.type === "string" ? obj.type : "";
  if (type === "text" && typeof obj.text === "string") {
    return obj.text;
  }
  if (type === "hardBreak") {
    return "\n";
  }
  const inner = Array.isArray(obj.content)
    ? obj.content.map((c) => extractProseMirrorText(c, depth + 1)).join("")
    : "";
  if (
    type === "paragraph" ||
    type === "heading" ||
    type === "listItem" ||
    type === "blockquote"
  ) {
    return inner.trim() ? `${inner.trim()}\n` : "";
  }
  return inner;
}

interface LumaNextDataExtraction {
  hasNextData: boolean;
  title: string | null;
  description: string | null;
  start_at: string | null;
  end_at: string | null;
  timezone: string | null;
  location: string | null;
  city: string | null;
  event_type: EventType | null;
  category: string | null;
  organizer_name: string | null;
  poster_url: string | null;
  online_meeting_url: string | null;
  registration_url: string | null;
}

function extractLumaNextData(
  html: string,
  pageUrl: string
): LumaNextDataExtraction {
  const empty: LumaNextDataExtraction = {
    hasNextData: false,
    title: null,
    description: null,
    start_at: null,
    end_at: null,
    timezone: null,
    location: null,
    city: null,
    event_type: null,
    category: null,
    organizer_name: null,
    poster_url: null,
    online_meeting_url: null,
    registration_url: null,
  };

  const nextMatch = html.match(
    /<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!nextMatch?.[1]) {
    return empty;
  }

  try {
    const parsed = JSON.parse(nextMatch[1]) as Record<string, unknown>;
    const props = parsed?.props as Record<string, unknown> | undefined;
    const pageProps = props?.pageProps as Record<string, unknown> | undefined;
    const initialData = pageProps?.initialData as
      | Record<string, unknown>
      | undefined;
    const data = initialData?.data as Record<string, unknown> | undefined;

    if (!data || typeof data !== "object") {
      return { ...empty, hasNextData: true };
    }

    const ev = (data.event as Record<string, unknown> | undefined) ?? undefined;
    const hosts = Array.isArray(data.hosts)
      ? (data.hosts as Array<Record<string, unknown>>)
      : [];
    const calendar = data.calendar as Record<string, unknown> | undefined;
    const categories = Array.isArray(data.categories)
      ? (data.categories as Array<Record<string, unknown>>)
      : [];

    const title = ev ? cleanText(ev.name, 200) : null;
    const mirrorText = data.description_mirror
      ? cleanText(extractProseMirrorText(data.description_mirror), 4000)
      : null;
    const description =
      mirrorText ||
      (ev ? cleanText(ev.description, 4000) : null) ||
      cleanText(data.description, 4000);

    const startAt = normalizeIsoTimestamp(ev?.start_at ?? data.start_at).iso;
    const endAt = normalizeIsoTimestamp(ev?.end_at).iso;
    const timezone = cleanText(ev?.timezone, 64);

    let eventType: EventType | null = null;
    const rawLocType =
      typeof ev?.location_type === "string"
        ? ev.location_type.toLowerCase().trim()
        : "";
    if (
      rawLocType === "online" ||
      rawLocType === "offline" ||
      rawLocType === "hybrid"
    ) {
      eventType = rawLocType;
    }

    const geo = ev?.geo_address_info as Record<string, unknown> | undefined;
    const city = cleanText(geo?.city, 80);
    const fullAddr = cleanText(geo?.full_address, 300);
    const shortVenue = cleanText(geo?.address, 180);
    const region = cleanText(geo?.region, 80);
    const fallbackAddr = [shortVenue, city, region].filter(Boolean).join(", ");
    const location = fullAddr || (fallbackAddr ? fallbackAddr.slice(0, 300) : null);

    const hostNames = hosts
      .map((h) => cleanText(h?.name, 80))
      .filter((n): n is string => Boolean(n));
    const calendarName = cleanText(calendar?.name, 100);
    const organizerName =
      hostNames.length > 0
        ? hostNames.slice(0, 3).join(", ").slice(0, 120)
        : calendarName;

    const category =
      categories.length > 0 ? cleanText(categories[0]?.name, 60) : null;

    const coverImage = data.cover_image as Record<string, unknown> | undefined;
    const posterUrl =
      resolveSafeHttpUrl(ev?.cover_url, pageUrl, 500) ||
      resolveSafeHttpUrl(coverImage?.url, pageUrl, 500);

    const onlineMeetingUrl = resolveSafeHttpUrl(
      ev?.meeting_url ?? ev?.zoom_meeting_url,
      pageUrl,
      1000
    );

    const slug = typeof ev?.url === "string" ? ev.url.trim() : "";
    const registrationUrl = slug
      ? resolveSafeHttpUrl(
          slug.startsWith("http") ? slug : `/${slug.replace(/^\/+/, "")}`,
          pageUrl,
          1000
        )
      : null;

    return {
      hasNextData: true,
      title,
      description,
      start_at: startAt,
      end_at: endAt,
      timezone,
      location,
      city,
      event_type: eventType,
      category,
      organizer_name: organizerName,
      poster_url: posterUrl,
      online_meeting_url: onlineMeetingUrl,
      registration_url: registrationUrl,
    };
  } catch {
    return { ...empty, hasNextData: true };
  }
}

function mapAttendanceModeToEventType(
  attendanceMode: unknown,
  locationNode: unknown
): EventType | null {
  if (typeof attendanceMode === "string") {
    const lower = attendanceMode.toLowerCase();
    if (lower.includes("mixed")) return "hybrid";
    if (lower.includes("online")) return "online";
    if (lower.includes("offline")) return "offline";
  }

  if (Array.isArray(locationNode)) {
    const hasVirtual = locationNode.some(
      (item) =>
        item &&
        typeof item === "object" &&
        String((item as Record<string, unknown>)["@type"] || "")
          .toLowerCase()
          .includes("virtual")
    );
    const hasPlace = locationNode.some(
      (item) =>
        item &&
        typeof item === "object" &&
        String((item as Record<string, unknown>)["@type"] || "")
          .toLowerCase()
          .includes("place")
    );
    if (hasVirtual && hasPlace) return "hybrid";
    if (hasVirtual) return "online";
    if (hasPlace) return "offline";
  }

  if (locationNode && typeof locationNode === "object") {
    const locType = String(
      (locationNode as Record<string, unknown>)["@type"] || ""
    ).toLowerCase();
    if (locType.includes("virtual")) return "online";
    if (locType.includes("place")) return "offline";
  }

  return null;
}

function extractLocationFields(
  locationNode: unknown,
  baseUrl: string
): {
  location: string | null;
  city: string | null;
  onlineMeetingUrl: string | null;
} {
  if (!locationNode) {
    return { location: null, city: null, onlineMeetingUrl: null };
  }

  const nodes = Array.isArray(locationNode) ? locationNode : [locationNode];
  const physicalParts: string[] = [];
  let city: string | null = null;
  let onlineMeetingUrl: string | null = null;

  for (const node of nodes) {
    if (typeof node === "string") {
      const cleaned = cleanText(node, 250);
      if (cleaned) physicalParts.push(cleaned);
      continue;
    }
    if (!node || typeof node !== "object") continue;

    const obj = node as Record<string, unknown>;
    const typeStr = String(obj["@type"] || "").toLowerCase();

    if (typeStr.includes("virtual")) {
      const virtualUrl = resolveSafeHttpUrl(obj.url, baseUrl);
      if (virtualUrl && !onlineMeetingUrl) {
        onlineMeetingUrl = virtualUrl;
      }
      continue;
    }

    const name = cleanText(obj.name, 140);
    const addr = obj.address;
    let formattedAddr: string | null = null;

    if (typeof addr === "string") {
      formattedAddr = cleanText(addr, 200);
    } else if (addr && typeof addr === "object") {
      const addrObj = addr as Record<string, unknown>;
      const street = cleanText(addrObj.streetAddress, 140);
      const locality = cleanText(addrObj.addressLocality, 80);
      const region = cleanText(addrObj.addressRegion, 80);
      if (locality && !city) city = locality;

      const joined = [street, locality, region]
        .filter((part): part is string => Boolean(part))
        .join(", ");
      if (joined) {
        formattedAddr = joined;
      }
    }

    if (name && formattedAddr) {
      if (formattedAddr.toLowerCase().startsWith(name.toLowerCase())) {
        physicalParts.push(formattedAddr);
      } else {
        physicalParts.push(`${name}, ${formattedAddr}`);
      }
    } else if (formattedAddr) {
      physicalParts.push(formattedAddr);
    } else if (name) {
      physicalParts.push(name);
    }
  }

  const combinedLocation =
    physicalParts.length > 0
      ? physicalParts.join(" — ").slice(0, 300)
      : null;

  return {
    location: combinedLocation,
    city,
    onlineMeetingUrl,
  };
}

function stripHtmlToReadableText(html: string): string {
  const withoutBlocks = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|template)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h1|h2|h3|h4|section|article|br|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(withoutBlocks);
  return decoded
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 12_000);
}

/**
 * Deterministically extracts JSON-LD Event blocks, platform Next.js hydration
 * payloads (such as Luma __NEXT_DATA__), Open Graph/Twitter metadata, canonical links,
 * and bounded readable page text from public HTML.
 */
export function extractStructuredDataFromHtml(
  html: string,
  pageUrl: string
): StructuredHtmlExtraction {
  const metaMap = new Map<string, string>();
  const metaRegex = /<meta\b[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaRegex.exec(html)) !== null) {
    const attrs = parseAttributes(metaMatch[0]);
    const key = (attrs.property || attrs.name || "").toLowerCase();
    const content = attrs.content;
    if (key && content && !metaMap.has(key)) {
      metaMap.set(key, content);
    }
  }

  let canonicalUrl: string | null = null;
  const linkRegex = /<link\b[^>]*>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(html)) !== null) {
    const attrs = parseAttributes(linkMatch[0]);
    if (
      attrs.rel?.toLowerCase().split(/\s+/).includes("canonical") &&
      attrs.href
    ) {
      canonicalUrl = resolveSafeHttpUrl(attrs.href, pageUrl);
      if (canonicalUrl) break;
    }
  }

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const htmlTitle = titleMatch ? cleanText(titleMatch[1], 200) : null;

  const jsonLdEvents = parseJsonLdEvents(html);
  const primaryJsonLd = jsonLdEvents[0] ?? null;
  const usedJsonLd = Boolean(primaryJsonLd);

  const lumaData = extractLumaNextData(html, pageUrl);

  const ogTitle = cleanText(
    metaMap.get("og:title") || metaMap.get("twitter:title"),
    200
  );
  const ogDesc = cleanText(
    metaMap.get("og:description") ||
      metaMap.get("twitter:description") ||
      metaMap.get("description"),
    3000
  );
  const ogImage = resolveSafeHttpUrl(
    metaMap.get("og:image:secure_url") ||
      metaMap.get("og:image") ||
      metaMap.get("twitter:image") ||
      metaMap.get("twitter:image:src"),
    pageUrl,
    500
  );
  const metaAuthor = cleanText(
    metaMap.get("author") || metaMap.get("article:author"),
    120
  );
  const usedOpenGraph = Boolean(ogTitle || ogDesc || ogImage);

  // JSON-LD Event fields
  const ldTitle = primaryJsonLd ? cleanText(primaryJsonLd.name, 200) : null;
  const ldDesc = primaryJsonLd
    ? cleanText(primaryJsonLd.description, 4000)
    : null;
  const rawLdStart = primaryJsonLd?.startDate;
  const rawLdEnd = primaryJsonLd?.endDate;
  const ldStartRes = normalizeIsoTimestamp(rawLdStart);
  const ldEndRes = normalizeIsoTimestamp(rawLdEnd);
  const metaStartRes = normalizeIsoTimestamp(metaMap.get("event:start_time"));
  const metaEndRes = normalizeIsoTimestamp(metaMap.get("event:end_time"));

  const finalStartIso = ldStartRes.iso || lumaData.start_at || metaStartRes.iso;
  const finalEndIso = ldEndRes.iso || lumaData.end_at || metaEndRes.iso;
  const startDateOnly = Boolean(
    ldStartRes.iso ? ldStartRes.dateOnly : !lumaData.start_at && metaStartRes.dateOnly
  );
  const endDateOnly = Boolean(
    ldEndRes.iso ? ldEndRes.dateOnly : !lumaData.end_at && metaEndRes.dateOnly
  );
  const ldTimezone = extractTimezoneFromIso(rawLdStart);
  const embeddedIanaTz = !lumaData.timezone
    ? extractIanaTimeZoneFromEmbeddedJson(html)
    : null;
  const ldType = primaryJsonLd
    ? mapAttendanceModeToEventType(
        primaryJsonLd.eventAttendanceMode,
        primaryJsonLd.location
      )
    : null;
  const ldLocFields = primaryJsonLd
    ? extractLocationFields(primaryJsonLd.location, pageUrl)
    : { location: null, city: null, onlineMeetingUrl: null };

  const rawOrganizer = primaryJsonLd?.organizer;
  let ldOrganizerName: string | null = null;
  if (typeof rawOrganizer === "string") {
    ldOrganizerName = cleanText(rawOrganizer, 120);
  } else if (
    Array.isArray(rawOrganizer) &&
    rawOrganizer[0] &&
    typeof rawOrganizer[0] === "object"
  ) {
    ldOrganizerName = cleanText(
      (rawOrganizer[0] as Record<string, unknown>).name,
      120
    );
  } else if (rawOrganizer && typeof rawOrganizer === "object") {
    ldOrganizerName = cleanText(
      (rawOrganizer as Record<string, unknown>).name,
      120
    );
  }

  let ldImage: string | null = null;
  const rawImage = primaryJsonLd?.image;
  if (typeof rawImage === "string") {
    ldImage = resolveSafeHttpUrl(rawImage, pageUrl, 500);
  } else if (Array.isArray(rawImage)) {
    for (const candidate of rawImage) {
      if (typeof candidate === "string") {
        const url = resolveSafeHttpUrl(candidate, pageUrl, 500);
        if (url && !url.includes("/cdn-cgi/image/")) {
          ldImage = url;
          break;
        }
        if (url && !ldImage) ldImage = url;
      }
    }
  } else if (rawImage && typeof rawImage === "object") {
    ldImage = resolveSafeHttpUrl(
      (rawImage as Record<string, unknown>).url,
      pageUrl,
      500
    );
  }

  let ldRegUrl: string | null = null;
  if (primaryJsonLd?.offers && typeof primaryJsonLd.offers === "object") {
    const offerObj = Array.isArray(primaryJsonLd.offers)
      ? (primaryJsonLd.offers[0] as Record<string, unknown>)
      : (primaryJsonLd.offers as Record<string, unknown>);
    ldRegUrl = resolveSafeHttpUrl(offerObj?.url, pageUrl);
  }
  if (!ldRegUrl && primaryJsonLd?.url) {
    ldRegUrl = resolveSafeHttpUrl(primaryJsonLd.url, pageUrl);
  }

  const ogRegUrl = resolveSafeHttpUrl(metaMap.get("og:url"), pageUrl);
  const explicitRegUrl =
    ldRegUrl || lumaData.registration_url || ogRegUrl || canonicalUrl;

  const domReadableText = stripHtmlToReadableText(html);

  return {
    title: ldTitle || lumaData.title || ogTitle || htmlTitle,
    description: ldDesc || lumaData.description || ogDesc,
    start_at: finalStartIso,
    end_at: finalEndIso,
    start_at_date_only: startDateOnly,
    end_at_date_only: endDateOnly,
    timezone:
      lumaData.timezone ||
      embeddedIanaTz ||
      ldTimezone ||
      extractTimezoneFromIso(metaMap.get("event:start_time")) ||
      null,
    location: lumaData.location || ldLocFields.location,
    city: lumaData.city || ldLocFields.city,
    event_type: ldType || lumaData.event_type,
    category: lumaData.category,
    organizer_name: lumaData.organizer_name || ldOrganizerName || metaAuthor,
    registration_url: explicitRegUrl,
    registration_url_explicit: Boolean(explicitRegUrl),
    online_meeting_url:
      ldLocFields.onlineMeetingUrl || lumaData.online_meeting_url,
    poster_url: lumaData.poster_url || ldImage || ogImage,
    canonical_url: canonicalUrl || ogRegUrl,
    readable_text: domReadableText,
    used_json_ld: usedJsonLd,
    used_open_graph: usedOpenGraph,
    has_next_data: lumaData.hasNextData,
  };
}
