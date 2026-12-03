import { AppStorageError, getStore } from "./redis";
import type { SnippetItem, ValidatedSnippetInput } from "./types";
import { normalizeSnippetCategory } from "./validation";

// Snippet data lives in its own `linkedme:snippets` namespace so link keys stay untouched.
export const SNIPPET_KEYS = {
  allIds: "linkedme:snippets:ids",
  snippet: (id: string) => `linkedme:snippets:item:${id}`,
} as const;

function toIsoOrNow(value: unknown, fallback: string): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? new Date(value).toISOString()
    : fallback;
}

function normalizeStoredSnippet(raw: SnippetItem): SnippetItem {
  const now = new Date().toISOString();
  const copyCount =
    typeof raw.copyCount === "number" &&
    Number.isFinite(raw.copyCount) &&
    raw.copyCount > 0
      ? Math.floor(raw.copyCount)
      : 0;

  return {
    id: raw.id,
    title: typeof raw.title === "string" && raw.title ? raw.title : "Untitled snippet",
    content: typeof raw.content === "string" ? raw.content : "",
    category: normalizeSnippetCategory(raw.category),
    copyCount,
    lastCopiedAt: raw.lastCopiedAt
      ? toIsoOrNow(raw.lastCopiedAt, now)
      : null,
    createdAt: toIsoOrNow(raw.createdAt, now),
    updatedAt: toIsoOrNow(raw.updatedAt, now),
  };
}

function buildSnippet(input: ValidatedSnippetInput): SnippetItem {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: input.title,
    content: input.content,
    category: input.category,
    copyCount: 0,
    lastCopiedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function listAllSnippets(): Promise<SnippetItem[]> {
  const store = getStore();
  const ids = await store.smembers(SNIPPET_KEYS.allIds);
  if (!ids || ids.length === 0) return [];

  const rawItems = await store.mget<SnippetItem>(
    ...ids.map((id) => SNIPPET_KEYS.snippet(id))
  );

  const items: SnippetItem[] = [];
  const staleIds: string[] = [];

  ids.forEach((id, index) => {
    const raw = rawItems[index];
    if (raw && typeof raw === "object" && typeof raw.id === "string") {
      items.push(normalizeStoredSnippet(raw));
    } else {
      staleIds.push(id);
    }
  });

  if (staleIds.length > 0) {
    await store.srem(SNIPPET_KEYS.allIds, ...staleIds);
  }

  items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return items;
}

export async function getSnippetById(id: string): Promise<SnippetItem | null> {
  const store = getStore();
  const raw = await store.get<SnippetItem>(SNIPPET_KEYS.snippet(id));
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string") return null;
  return normalizeStoredSnippet(raw);
}

export async function createSnippet(
  input: ValidatedSnippetInput
): Promise<SnippetItem> {
  const store = getStore();
  const item = buildSnippet(input);

  await store.set(SNIPPET_KEYS.snippet(item.id), item);
  await store.sadd(SNIPPET_KEYS.allIds, item.id);
  return item;
}

export async function createSnippetsBatch(
  inputs: ValidatedSnippetInput[]
): Promise<SnippetItem[]> {
  if (inputs.length === 0) return [];
  const store = getStore();
  const items = inputs.map(buildSnippet);

  for (const item of items) {
    await store.set(SNIPPET_KEYS.snippet(item.id), item);
  }
  await store.sadd(SNIPPET_KEYS.allIds, ...items.map((item) => item.id));

  return items;
}

export async function updateSnippet(
  id: string,
  input: ValidatedSnippetInput
): Promise<SnippetItem> {
  const existing = await getSnippetById(id);
  if (!existing) {
    throw new AppStorageError("Snippet not found.", 404);
  }

  const updated: SnippetItem = {
    ...existing,
    title: input.title,
    content: input.content,
    category: input.category,
    updatedAt: new Date().toISOString(),
  };

  const store = getStore();
  await store.set(SNIPPET_KEYS.snippet(id), updated);
  return updated;
}

export async function deleteSnippet(id: string): Promise<void> {
  const existing = await getSnippetById(id);
  if (!existing) {
    throw new AppStorageError("Snippet not found.", 404);
  }

  const store = getStore();
  await Promise.all([
    store.del(SNIPPET_KEYS.snippet(id)),
    store.srem(SNIPPET_KEYS.allIds, id),
  ]);
}

// Copy tracking keeps the rotation readable: copyCount totals usage, lastCopiedAt drives Copy Next.
export async function recordSnippetCopy(id: string): Promise<SnippetItem> {
  const existing = await getSnippetById(id);
  if (!existing) {
    throw new AppStorageError("Snippet not found.", 404);
  }

  const updated: SnippetItem = {
    ...existing,
    copyCount: existing.copyCount + 1,
    lastCopiedAt: new Date().toISOString(),
  };

  const store = getStore();
  await store.set(SNIPPET_KEYS.snippet(id), updated);
  return updated;
}
