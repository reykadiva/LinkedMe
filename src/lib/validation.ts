import {
  LINK_CATEGORIES,
  type LinkCategory,
  type LinkItem,
  type ValidatedLinkInput,
} from "./types";

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-_]{0,62}[a-z0-9])?$/;
const RESERVED_SLUGS = new Set(["api", "login", "logout", "_next", "static"]);

export function sanitizeSlugInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
}

export function validateSlug(
  raw: unknown
): { ok: true; slug: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Slug wajib berupa teks." };
  }
  const slug = raw.trim().toLowerCase();
  if (!slug) {
    return { ok: false, error: "Slug pendek wajib diisi." };
  }
  if (slug.length > 64) {
    return { ok: false, error: "Slug maksimal 64 karakter." };
  }
  if (!SLUG_PATTERN.test(slug)) {
    return {
      ok: false,
      error:
        "Slug hanya boleh berisi huruf kecil, angka, tanda hubung (-), atau garis bawah (_), serta diawali dan diakhiri huruf/angka.",
    };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { ok: false, error: `Slug "${slug}" dicadangkan oleh sistem.` };
  }
  return { ok: true, slug };
}

export function validateHttpUrl(
  raw: unknown
): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, error: "URL tujuan wajib diisi." };
  }
  const trimmed = raw.trim();
  if (trimmed.length > 2048) {
    return { ok: false, error: "URL tujuan terlalu panjang (maksimal 2048 karakter)." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        ok: false,
        error: "URL harus diawali dengan protokol http:// atau https://.",
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: "Format URL tujuan tidak valid." };
  }
}

// Block loopback, link-local, RFC1918, and cloud metadata targets during server-side ping checks.
export function isSafePingTarget(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "URL tidak valid." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Protokol URL tidak didukung untuk ping." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "0:0:0:0:0:0:0:1" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  ) {
    return {
      ok: false,
      error: "Host lokal atau jaringan internal diblokir dari server ping.",
    };
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    const isPrivate =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127);

    if (isPrivate) {
      return {
        ok: false,
        error: "Alamat IP privat atau metadata cloud diblokir dari server ping.",
      };
    }
  }

  return { ok: true, url: parsed };
}

export function isValidCategory(value: unknown): value is LinkCategory {
  return (
    typeof value === "string" &&
    (LINK_CATEGORIES as readonly string[]).includes(value)
  );
}

export function normalizeTags(raw: unknown): string[] {
  const source: string[] = Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === "string")
    : typeof raw === "string"
      ? raw.split(",")
      : [];

  const seen = new Set<string>();
  const clean: string[] = [];

  for (const entry of source) {
    const tag = entry.trim().replace(/^#+/, "").slice(0, 28);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(tag);
    if (clean.length >= 12) break;
  }

  return clean;
}

export function validateLinkInput(
  payload: unknown
): { ok: true; data: ValidatedLinkInput } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Payload data link tidak valid." };
  }

  const record = payload as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.trim() : "";
  if (!title) {
    return { ok: false, error: "Judul link wajib diisi." };
  }
  if (title.length > 120) {
    return { ok: false, error: "Judul link maksimal 120 karakter." };
  }

  const urlCheck = validateHttpUrl(record.url);
  if (!urlCheck.ok) return urlCheck;

  const slugCheck = validateSlug(record.slug);
  if (!slugCheck.ok) return slugCheck;

  const category: LinkCategory = isValidCategory(record.category)
    ? record.category
    : "Lainnya";

  const note =
    typeof record.note === "string" ? record.note.trim().slice(0, 500) : "";
  const pinned = Boolean(record.pinned);
  const tags = normalizeTags(record.tags);

  return {
    ok: true,
    data: {
      title,
      url: urlCheck.url,
      slug: slugCheck.slug,
      category,
      tags,
      note,
      pinned,
    },
  };
}

export function coerceImportedLink(
  raw: unknown
): { ok: true; item: LinkItem } | { ok: false; error: string } {
  const baseCheck = validateLinkInput(raw);
  if (!baseCheck.ok) return baseCheck;

  const record = raw as Record<string, unknown>;
  const now = new Date().toISOString();
  const id =
    typeof record.id === "string" && record.id.trim().length >= 6
      ? record.id.trim().slice(0, 64)
      : crypto.randomUUID();

  const clicks =
    typeof record.clicks === "number" &&
    Number.isFinite(record.clicks) &&
    record.clicks >= 0
      ? Math.floor(record.clicks)
      : 0;

  const lastAccessedAt =
    typeof record.lastAccessedAt === "string" &&
    !Number.isNaN(Date.parse(record.lastAccessedAt))
      ? new Date(record.lastAccessedAt).toISOString()
      : null;

  const createdAt =
    typeof record.createdAt === "string" &&
    !Number.isNaN(Date.parse(record.createdAt))
      ? new Date(record.createdAt).toISOString()
      : now;

  const updatedAt =
    typeof record.updatedAt === "string" &&
    !Number.isNaN(Date.parse(record.updatedAt))
      ? new Date(record.updatedAt).toISOString()
      : now;

  let lastCheck: LinkItem["lastCheck"] = null;
  if (record.lastCheck && typeof record.lastCheck === "object") {
    const lc = record.lastCheck as Record<string, unknown>;
    const state = lc.state;
    if (
      state === "online" ||
      state === "slow" ||
      state === "down" ||
      state === "unchecked"
    ) {
      lastCheck = {
        state,
        statusCode: typeof lc.statusCode === "number" ? lc.statusCode : null,
        latencyMs: typeof lc.latencyMs === "number" ? lc.latencyMs : null,
        checkedAt:
          typeof lc.checkedAt === "string" && !Number.isNaN(Date.parse(lc.checkedAt))
            ? new Date(lc.checkedAt).toISOString()
            : now,
        error: typeof lc.error === "string" ? lc.error.slice(0, 180) : undefined,
      };
    }
  }

  return {
    ok: true,
    item: {
      id,
      ...baseCheck.data,
      clicks,
      lastAccessedAt,
      lastCheck,
      createdAt,
      updatedAt,
    },
  };
}
