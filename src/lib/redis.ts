import { Redis } from "@upstash/redis";
import type {
  LinkItem,
  LinkStatusCheck,
  ValidatedLinkInput,
} from "./types";
import { normalizeCategory } from "./validation";

export const REDIS_KEYS = {
  allIds: "linkedme:links:ids",
  link: (id: string) => `linkedme:link:${id}`,
  slug: (slug: string) => `linkedme:slug:${slug}`,
  loginRateLimit: (ip: string) => `linkedme:ratelimit:login:${ip}`,
} as const;

export class AppStorageError extends Error {
  readonly status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "AppStorageError";
    this.status = status;
  }
}

export interface KvStore {
  get<T>(key: string): Promise<T | null>;
  mget<T>(...keys: string[]): Promise<(T | null)[]>;
  set(
    key: string,
    value: unknown,
    opts?: { nx?: boolean; ex?: number }
  ): Promise<string | null>;
  del(...keys: string[]): Promise<number>;
  smembers(key: string): Promise<string[]>;
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
}

// ponytail: in-memory KV adapter strictly opt-in via LINKEDME_MEMORY_STORE=1 for local automated verification without cloud credentials.
class MemoryKvStore implements KvStore {
  private values = new Map<string, { value: unknown; expiresAt: number | null }>();
  private sets = new Map<string, Set<string>>();

  private isExpired(entry: { expiresAt: number | null } | undefined): boolean {
    return Boolean(entry?.expiresAt && entry.expiresAt <= Date.now());
  }

  private readRaw(key: string): unknown | null {
    const entry = this.values.get(key);
    if (!entry) return null;
    if (this.isExpired(entry)) {
      this.values.delete(key);
      return null;
    }
    return entry.value;
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = this.readRaw(key);
    return raw === null ? null : (structuredClone(raw) as T);
  }

  async mget<T>(...keys: string[]): Promise<(T | null)[]> {
    return keys.map((key) => {
      const raw = this.readRaw(key);
      return raw === null ? null : (structuredClone(raw) as T);
    });
  }

  async set(
    key: string,
    value: unknown,
    opts?: { nx?: boolean; ex?: number }
  ): Promise<string | null> {
    const current = this.readRaw(key);
    if (opts?.nx && current !== null) {
      return null;
    }
    const expiresAt = opts?.ex ? Date.now() + opts.ex * 1000 : null;
    this.values.set(key, { value: structuredClone(value), expiresAt });
    return "OK";
  }

  async del(...keys: string[]): Promise<number> {
    let removed = 0;
    for (const key of keys) {
      if (this.values.delete(key)) removed++;
      if (this.sets.delete(key)) removed++;
    }
    return removed;
  }

  async smembers(key: string): Promise<string[]> {
    return Array.from(this.sets.get(key) ?? []);
  }

  async sadd(key: string, ...members: string[]): Promise<number> {
    let set = this.sets.get(key);
    if (!set) {
      set = new Set();
      this.sets.set(key, set);
    }
    let added = 0;
    for (const member of members) {
      if (!set.has(member)) {
        set.add(member);
        added++;
      }
    }
    return added;
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    const set = this.sets.get(key);
    if (!set) return 0;
    let removed = 0;
    for (const member of members) {
      if (set.delete(member)) removed++;
    }
    return removed;
  }

  async incr(key: string): Promise<number> {
    const existing = this.values.get(key);
    if (existing && !this.isExpired(existing)) {
      const next = Number(existing.value || 0) + 1;
      existing.value = next;
      return next;
    }
    this.values.set(key, { value: 1, expiresAt: null });
    return 1;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const existing = this.values.get(key);
    if (!existing || this.isExpired(existing)) return 0;
    existing.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async ttl(key: string): Promise<number> {
    const existing = this.values.get(key);
    if (!existing || this.isExpired(existing)) return -2;
    if (!existing.expiresAt) return -1;
    return Math.max(1, Math.ceil((existing.expiresAt - Date.now()) / 1000));
  }
}

class UpstashKvStore implements KvStore {
  constructor(private readonly client: Redis) {}

  get<T>(key: string): Promise<T | null> {
    return this.client.get<T>(key);
  }

  mget<T>(...keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return Promise.resolve([]);
    return this.client.mget<(T | null)[]>(...keys);
  }

  async set(
    key: string,
    value: unknown,
    opts?: { nx?: boolean; ex?: number }
  ): Promise<string | null> {
    if (opts?.nx && opts?.ex) {
      return (await this.client.set(key, value, {
        nx: true,
        ex: opts.ex,
      })) as string | null;
    }
    if (opts?.nx) {
      return (await this.client.set(key, value, { nx: true })) as string | null;
    }
    if (opts?.ex) {
      return (await this.client.set(key, value, { ex: opts.ex })) as string | null;
    }
    return (await this.client.set(key, value)) as string | null;
  }

  del(...keys: string[]): Promise<number> {
    if (keys.length === 0) return Promise.resolve(0);
    return this.client.del(...keys);
  }

  smembers(key: string): Promise<string[]> {
    return this.client.smembers(key);
  }

  sadd(key: string, ...members: string[]): Promise<number> {
    if (members.length === 0) return Promise.resolve(0);
    const [first, ...rest] = members;
    return this.client.sadd(key, first, ...rest);
  }

  srem(key: string, ...members: string[]): Promise<number> {
    if (members.length === 0) return Promise.resolve(0);
    const [first, ...rest] = members;
    return this.client.srem(key, first, ...rest);
  }

  incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  expire(key: string, seconds: number): Promise<number> {
    return this.client.expire(key, seconds);
  }

  ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }
}

const globalForStore = globalThis as unknown as {
  __linkedMeStore?: KvStore;
};

export function getStore(): KvStore {
  if (globalForStore.__linkedMeStore) {
    return globalForStore.__linkedMeStore;
  }

  if (process.env.LINKEDME_MEMORY_STORE === "1") {
    globalForStore.__linkedMeStore = new MemoryKvStore();
    return globalForStore.__linkedMeStore;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!url || !token) {
    throw new AppStorageError(
      "Upstash Redis credentials are not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in your environment variables.",
      503
    );
  }

  const client = new Redis({ url, token });
  globalForStore.__linkedMeStore = new UpstashKvStore(client);
  return globalForStore.__linkedMeStore;
}

function normalizeStoredLink(item: LinkItem): LinkItem {
  const normalizedCategory = normalizeCategory(item.category);
  if (item.category === normalizedCategory) return item;
  return { ...item, category: normalizedCategory };
}

export async function listAllLinks(): Promise<LinkItem[]> {
  const store = getStore();
  const ids = await store.smembers(REDIS_KEYS.allIds);
  if (!ids || ids.length === 0) return [];

  const keys = ids.map((id) => REDIS_KEYS.link(id));
  const rawItems = await store.mget<LinkItem>(...keys);

  const items: LinkItem[] = [];
  for (const item of rawItems) {
    if (item && typeof item === "object" && typeof item.id === "string") {
      items.push(normalizeStoredLink(item));
    }
  }

  items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });

  return items;
}

export async function getLinkById(id: string): Promise<LinkItem | null> {
  const store = getStore();
  const item = await store.get<LinkItem>(REDIS_KEYS.link(id));
  return item ? normalizeStoredLink(item) : null;
}

export async function getLinkBySlug(slug: string): Promise<LinkItem | null> {
  const store = getStore();
  const id = await store.get<string>(REDIS_KEYS.slug(slug.toLowerCase()));
  if (!id) return null;
  const item = await store.get<LinkItem>(REDIS_KEYS.link(id));
  return item ? normalizeStoredLink(item) : null;
}

export async function createLink(input: ValidatedLinkInput): Promise<LinkItem> {
  const store = getStore();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  // Reserve slug atomically with NX so concurrent requests cannot collide.
  const reserved = await store.set(REDIS_KEYS.slug(input.slug), id, {
    nx: true,
  });
  if (reserved !== "OK") {
    throw new AppStorageError(
      `Slug "${input.slug}" is already in use by another link. Choose a unique slug.`,
      409
    );
  }

  const item: LinkItem = {
    id,
    ...input,
    clicks: 0,
    lastAccessedAt: null,
    lastCheck: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await store.set(REDIS_KEYS.link(id), item);
    await store.sadd(REDIS_KEYS.allIds, id);
    return item;
  } catch (err) {
    await store.del(REDIS_KEYS.slug(input.slug));
    throw err;
  }
}

export async function updateLink(
  id: string,
  input: Partial<ValidatedLinkInput> & { pinned?: boolean }
): Promise<LinkItem> {
  const store = getStore();
  const rawExisting = await store.get<LinkItem>(REDIS_KEYS.link(id));
  if (!rawExisting) {
    throw new AppStorageError("Link not found.", 404);
  }
  const existing = normalizeStoredLink(rawExisting);

  const nextSlug = input.slug ? input.slug.toLowerCase() : existing.slug;
  const slugChanged = nextSlug !== existing.slug;

  if (slugChanged) {
    const reserved = await store.set(REDIS_KEYS.slug(nextSlug), id, {
      nx: true,
    });
    if (reserved !== "OK") {
      throw new AppStorageError(
        `Slug "${nextSlug}" is already in use by another link.`,
        409
      );
    }
  }

  const updated: LinkItem = {
    ...existing,
    title: input.title ?? existing.title,
    url: input.url ?? existing.url,
    slug: nextSlug,
    category: input.category ?? existing.category,
    tags: input.tags ?? existing.tags,
    note: input.note ?? existing.note,
    pinned: input.pinned ?? existing.pinned,
    // Reset stale check telemetry if target URL changed.
    lastCheck:
      input.url && input.url !== existing.url ? null : existing.lastCheck,
    updatedAt: new Date().toISOString(),
  };

  await store.set(REDIS_KEYS.link(id), updated);
  await store.sadd(REDIS_KEYS.allIds, id);

  if (slugChanged) {
    await store.del(REDIS_KEYS.slug(existing.slug));
  }

  return updated;
}

export async function deleteLink(id: string): Promise<void> {
  const store = getStore();
  const existing = await store.get<LinkItem>(REDIS_KEYS.link(id));
  if (!existing) {
    throw new AppStorageError("Link not found.", 404);
  }

  await Promise.all([
    store.del(REDIS_KEYS.link(id), REDIS_KEYS.slug(existing.slug)),
    store.srem(REDIS_KEYS.allIds, id),
  ]);
}

export async function recordShortlinkVisit(
  slug: string
): Promise<LinkItem | null> {
  const store = getStore();
  const normalized = slug.trim().toLowerCase();
  const id = await store.get<string>(REDIS_KEYS.slug(normalized));
  if (!id) return null;

  const rawExisting = await store.get<LinkItem>(REDIS_KEYS.link(id));
  if (!rawExisting) return null;
  const existing = normalizeStoredLink(rawExisting);

  const updated: LinkItem = {
    ...existing,
    clicks: (existing.clicks || 0) + 1,
    lastAccessedAt: new Date().toISOString(),
  };

  await store.set(REDIS_KEYS.link(id), updated);
  return updated;
}

export async function saveLinkStatusChecks(
  updates: Array<{ id: string; check: LinkStatusCheck }>
): Promise<LinkItem[]> {
  if (updates.length === 0) return [];
  const store = getStore();

  const keys = updates.map((u) => REDIS_KEYS.link(u.id));
  const currentItems = await store.mget<LinkItem>(...keys);

  const saved: LinkItem[] = [];
  await Promise.all(
    updates.map(async ({ check }, idx) => {
      const rawExisting = currentItems[idx];
      if (!rawExisting) return;
      const existing = normalizeStoredLink(rawExisting);
      const next: LinkItem = {
        ...existing,
        lastCheck: check,
      };
      await store.set(REDIS_KEYS.link(existing.id), next);
      saved.push(next);
    })
  );

  return saved;
}

export async function importLinksBatch(
  incoming: LinkItem[],
  mode: "merge" | "replace"
): Promise<{ imported: number; skipped: number; total: number }> {
  const store = getStore();

  if (mode === "replace") {
    const existingLinks = await listAllLinks();
    const keysToDelete: string[] = [REDIS_KEYS.allIds];
    for (const item of existingLinks) {
      keysToDelete.push(REDIS_KEYS.link(item.id), REDIS_KEYS.slug(item.slug));
    }
    if (keysToDelete.length > 0) {
      await store.del(...keysToDelete);
    }
  }

  const currentLinks = mode === "replace" ? [] : await listAllLinks();
  const bySlug = new Map(currentLinks.map((l) => [l.slug, l]));
  const byId = new Map(currentLinks.map((l) => [l.id, l]));

  let imported = 0;
  let skipped = 0;
  const idsToRegister: string[] = [];

  for (const candidate of incoming) {
    const existingBySlug = bySlug.get(candidate.slug);
    const existingById = byId.get(candidate.id);

    // If another distinct record owns this slug during merge, skip to preserve uniqueness.
    if (
      existingBySlug &&
      (!existingById || existingBySlug.id !== existingById.id)
    ) {
      if (mode === "merge") {
        // Update existing record matching that slug with fresh fields while keeping its ID.
        const merged: LinkItem = {
          ...candidate,
          id: existingBySlug.id,
          updatedAt: new Date().toISOString(),
        };
        await store.set(REDIS_KEYS.link(merged.id), merged);
        await store.set(REDIS_KEYS.slug(merged.slug), merged.id);
        idsToRegister.push(merged.id);
        bySlug.set(merged.slug, merged);
        byId.set(merged.id, merged);
        imported++;
        continue;
      }
      skipped++;
      continue;
    }

    if (existingById && existingById.slug !== candidate.slug) {
      await store.del(REDIS_KEYS.slug(existingById.slug));
      bySlug.delete(existingById.slug);
    }

    await store.set(REDIS_KEYS.link(candidate.id), candidate);
    await store.set(REDIS_KEYS.slug(candidate.slug), candidate.id);
    idsToRegister.push(candidate.id);
    bySlug.set(candidate.slug, candidate);
    byId.set(candidate.id, candidate);
    imported++;
  }

  if (idsToRegister.length > 0) {
    await store.sadd(REDIS_KEYS.allIds, ...idsToRegister);
  }

  const finalIds = await store.smembers(REDIS_KEYS.allIds);
  return { imported, skipped, total: finalIds.length };
}
