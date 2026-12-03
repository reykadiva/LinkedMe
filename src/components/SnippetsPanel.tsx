"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useRouter } from "next/navigation";
import {
  SNIPPET_CATEGORIES,
  type SnippetCategory,
  type SnippetItem,
} from "@/lib/types";
import {
  CheckIcon,
  CopyIcon,
  EditIcon,
  NextArrowIcon,
  PlusIcon,
  SearchIcon,
  StackIcon,
  TrashIcon,
} from "./Icons";
import { SnippetBulkModal } from "./SnippetBulkModal";
import { SnippetFormModal } from "./SnippetFormModal";

const RECENT_COPY_WINDOW_MS = 30 * 60 * 1000;

interface SnippetsPanelProps {
  snippets: SnippetItem[];
  setSnippets: Dispatch<SetStateAction<SnippetItem[]>>;
  initialError: string | null;
  onNotify: (message: string, tone?: "neutral" | "error") => void;
}

function formatCopiedAt(iso: string | null): string {
  if (!iso) return "Never copied";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Never copied";

  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSec < 60) return "Copied just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Copied ${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `Copied ${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `Copied ${diffDay}d ago`;

  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(parsed));
}

function isRecentlyCopied(iso: string | null): boolean {
  if (!iso) return false;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return false;
  return Date.now() - parsed < RECENT_COPY_WINDOW_MS;
}

function needsFullTextView(content: string): boolean {
  return content.length > 240 || content.split("\n").length > 4;
}

export function SnippetsPanel({
  snippets,
  setSnippets,
  initialError,
  onNotify,
}: SnippetsPanelProps) {
  const router = useRouter();

  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | SnippetCategory>(
    "ALL"
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingSnippet, setEditingSnippet] = useState<SnippetItem | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SnippetItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const refreshSnippets = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/snippets", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as {
        snippets?: SnippetItem[];
        error?: string;
      };

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      if (!response.ok || !data.snippets) {
        setLoadError(data.error || "Failed to reload snippets from Redis.");
      } else {
        setSnippets(data.snippets);
      }
    } catch {
      setLoadError("Unable to reach the server to load snippets.");
    } finally {
      setRefreshing(false);
    }
  }, [router, setSnippets]);

  const applySnippet = useCallback(
    (item: SnippetItem) => {
      setSnippets((prev) =>
        prev.map((entry) => (entry.id === item.id ? item : entry))
      );
    },
    [setSnippets]
  );

  const copySnippet = useCallback(
    async (item: SnippetItem, origin: "card" | "next") => {
      try {
        await navigator.clipboard.writeText(item.content);
      } catch {
        onNotify("Failed to copy text to the browser clipboard.", "error");
        return;
      }

      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1600);

      const optimisticAt = new Date().toISOString();
      setSnippets((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                copyCount: entry.copyCount + 1,
                lastCopiedAt: optimisticAt,
              }
            : entry
        )
      );

      onNotify(
        origin === "next"
          ? `Copied next variation "${item.title}".`
          : `Copied "${item.title}".`
      );

      try {
        const response = await fetch(
          `/api/snippets/${encodeURIComponent(item.id)}/copy`,
          { method: "POST" }
        );
        const data = (await response.json().catch(() => ({}))) as {
          snippet?: SnippetItem;
        };
        if (response.ok && data.snippet) {
          applySnippet(data.snippet);
        } else {
          onNotify("Text copied, but copy tracking did not save.", "error");
        }
      } catch {
        onNotify("Text copied, but copy tracking did not save.", "error");
      }
    },
    [applySnippet, onNotify, setSnippets]
  );

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (deleteTarget) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [deleteTarget]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: snippets.length };
    for (const category of SNIPPET_CATEGORIES) counts[category] = 0;
    for (const item of snippets) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [snippets]);

  const filteredSnippets = useMemo(() => {
    const q = query.trim().toLowerCase();

    return snippets.filter((item) => {
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [snippets, query, categoryFilter]);

  const stalestSnippet = useMemo(() => {
    if (filteredSnippets.length === 0) return null;

    return [...filteredSnippets].sort((a, b) => {
      const aTime = a.lastCopiedAt ? Date.parse(a.lastCopiedAt) : 0;
      const bTime = b.lastCopiedAt ? Date.parse(b.lastCopiedAt) : 0;
      if (aTime !== bTime) return aTime - bTime;
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    })[0];
  }, [filteredSnippets]);

  const hasActiveFilters =
    query.trim().length > 0 || categoryFilter !== "ALL";

  function resetFilters() {
    setQuery("");
    setCategoryFilter("ALL");
  }

  async function confirmDeleteSnippet() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const response = await fetch(
        `/api/snippets/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        onNotify(data.error || "Failed to delete snippet.", "error");
        setDeleting(false);
        return;
      }
      const removedTitle = deleteTarget.title;
      setSnippets((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      setDeleting(false);
      onNotify(`Deleted "${removedTitle}".`);
    } catch {
      onNotify("Unable to reach the server while deleting the snippet.", "error");
      setDeleting(false);
    }
  }

  const openNewSnippetForm = () => {
    setEditingSnippet(null);
    setFormOpen(true);
  };

  return (
    <>
      <nav
        aria-label="Snippet search, category tags, and quick actions"
        className="border-b border-[#2A2A32] bg-[#111115]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={categoryFilter === "ALL"}
              onClick={() => setCategoryFilter("ALL")}
              className={`inline-flex items-center gap-1.5 min-h-11 rounded-md px-3 text-xs font-medium border transition-colors ${
                categoryFilter === "ALL"
                  ? "bg-[#F4F4F6] text-[#09090B] border-[#F4F4F6]"
                  : "bg-[#18181E] text-[#BDBDC7] border-[#636370] hover:text-[#F4F4F6]"
              }`}
            >
              <span>All</span>
              <span className="font-mono opacity-80">{categoryCounts.ALL}</span>
            </button>

            {SNIPPET_CATEGORIES.map((category) => {
              const active = categoryFilter === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategoryFilter(category)}
                  className={`inline-flex items-center gap-1.5 min-h-11 rounded-md px-3 text-xs font-medium border transition-colors ${
                    active
                      ? "bg-[#F4F4F6] text-[#09090B] border-[#F4F4F6]"
                      : "bg-[#18181E] text-[#BDBDC7] border-[#636370] hover:text-[#F4F4F6]"
                  }`}
                >
                  <span>{category}</span>
                  <span className="font-mono opacity-80">
                    {categoryCounts[category] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-5">
              <label
                htmlFor="snippet-filter-input"
                className="block text-xs font-medium text-[#BDBDC7] mb-1"
              >
                Search Snippets
              </label>
              <div className="relative">
                <SearchIcon className="w-4 h-4 text-[#9494A1] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="snippet-filter-input"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Filter by keyword, title, or tag..."
                  className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] pl-10 pr-3.5 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-wrap gap-2 lg:justify-end">
              <button
                type="button"
                disabled={!stalestSnippet}
                onClick={() => {
                  if (stalestSnippet) copySnippet(stalestSnippet, "next");
                }}
                title={
                  stalestSnippet
                    ? `Copy the variation with the oldest copy timestamp: "${stalestSnippet.title}"`
                    : "No snippet matches the current filter"
                }
                className="inline-flex items-center gap-2 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 text-sm text-[#F4F4F6] hover:bg-[#2A2A32] disabled:opacity-45"
              >
                <NextArrowIcon className="w-4 h-4" />
                <span>Copy Next</span>
              </button>

              <button
                type="button"
                onClick={() => setBulkOpen(true)}
                className="inline-flex items-center gap-2 min-h-11 rounded-md border border-[#636370] bg-[#111115] px-3 text-sm text-[#F4F4F6] hover:bg-[#18181E]"
              >
                <StackIcon className="w-4 h-4" />
                <span>Bulk Add</span>
              </button>

              <button
                type="button"
                onClick={openNewSnippetForm}
                className="inline-flex items-center gap-1.5 min-h-11 rounded-md bg-[#F4F4F6] px-3.5 text-sm font-semibold text-[#09090B] hover:bg-white active:bg-[#D4D4DC]"
              >
                <PlusIcon className="w-4 h-4" />
                <span>New Snippet</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8"
      >
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-5">
          <h1 className="text-xl font-semibold tracking-tight text-[#F4F4F6]">
            Promo Snippets
          </h1>
          <div className="flex items-center gap-3">
            <p className="font-mono text-xs text-[#9494A1]">
              Showing {filteredSnippets.length} of {snippets.length}{" "}
              {snippets.length === 1 ? "snippet" : "snippets"}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-11 px-2.5 -my-2 rounded font-mono text-xs text-[#F4F4F6] underline underline-offset-4 hover:text-white"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>

        {loadError && (
          <section
            role="alert"
            className="mb-6 rounded-lg border border-[#EF4444] bg-[#2A0E11] p-5 text-[#FCA5A5]"
          >
            <h2 className="text-base font-semibold text-[#F4F4F6] mb-1">
              Snippet storage is not ready
            </h2>
            <p className="text-sm leading-relaxed mb-4">{loadError}</p>
            <button
              type="button"
              onClick={refreshSnippets}
              disabled={refreshing}
              className="min-h-11 rounded-md border border-[#FCA5A5] bg-[#111115] px-4 py-2 text-sm font-medium text-[#F4F4F6] hover:bg-[#18181E]"
            >
              {refreshing ? "Reloading..." : "Retry"}
            </button>
          </section>
        )}

        {refreshing && (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 rounded-md border border-[#2A2A32] bg-[#111115] px-4 py-3 font-mono text-xs text-[#BDBDC7]"
          >
            Syncing snippets with Upstash Redis...
          </div>
        )}

        {!loadError && snippets.length === 0 ? (
          <section className="rounded-lg border border-[#2A2A32] bg-[#111115] px-6 py-14 text-center max-w-xl mx-auto my-6">
            <h2 className="text-lg font-semibold text-[#F4F4F6] mb-2">
              No promo snippets saved yet
            </h2>
            <p className="text-sm text-[#BDBDC7] leading-relaxed mb-6">
              Keep daily promo variations here so the next copy is one click away,
              and let the copy counter tell you which text you already sent today.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={openNewSnippetForm}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 rounded-md bg-[#F4F4F6] px-5 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-white"
              >
                <PlusIcon className="w-4 h-4" />
                <span>Write First Snippet</span>
              </button>
              <button
                type="button"
                onClick={() => setBulkOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-5 py-2.5 text-sm font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
              >
                <StackIcon className="w-4 h-4" />
                <span>Paste Bulk Text</span>
              </button>
            </div>
          </section>
        ) : !loadError && filteredSnippets.length === 0 ? (
          <section className="rounded-lg border border-[#2A2A32] bg-[#111115] px-6 py-12 text-center max-w-lg mx-auto my-6">
            <h2 className="text-base font-semibold text-[#F4F4F6] mb-1.5">
              No snippets match the active filter
            </h2>
            <p className="text-sm text-[#BDBDC7] mb-5">
              Try another keyword, or switch to the All category tag.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-11 rounded-md bg-[#F4F4F6] px-4 py-2 text-sm font-semibold text-[#09090B] hover:bg-white"
            >
              Reset All Filters
            </button>
          </section>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredSnippets.map((item) => {
              const copied = copiedId === item.id;
              const recent = isRecentlyCopied(item.lastCopiedAt);
              const showFullText = needsFullTextView(item.content);

              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-lg border border-[#2A2A32] bg-[#111115] p-4 sm:p-5 transition-colors hover:border-[#636370]"
                >
                  <div className="min-w-0 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rounded border border-[#2A2A32] bg-[#18181E] px-2 py-0.5 text-xs font-medium text-[#BDBDC7]">
                        {item.category}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] ${
                          recent
                            ? "border-[#F4F4F6] bg-[#F4F4F6] text-[#09090B] font-medium"
                            : "border-[#2A2A32] bg-[#09090B] text-[#9494A1]"
                        }`}
                      >
                        {formatCopiedAt(item.lastCopiedAt)}
                      </span>
                    </div>

                    <h2 className="text-base font-semibold text-[#F4F4F6] leading-snug break-words">
                      {item.title}
                    </h2>

                    <p className="whitespace-pre-line line-clamp-4 break-words text-sm text-[#BDBDC7] leading-relaxed">
                      {item.content}
                    </p>

                    {showFullText && (
                      <details className="pt-0.5">
                        <summary className="inline-flex items-center min-h-11 font-mono text-xs text-[#9494A1] hover:text-[#F4F4F6]">
                          Show full text
                        </summary>
                        <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-[#2A2A32] bg-[#09090B] p-3 font-mono text-xs leading-relaxed text-[#BDBDC7]">
                          {item.content}
                        </pre>
                      </details>
                    )}
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-[#2A2A32] space-y-3">
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#9494A1]">
                      <span>
                        {item.copyCount}{" "}
                        {item.copyCount === 1 ? "copy" : "copies"}
                      </span>
                      <span>
                        {item.updatedAt === item.createdAt
                          ? "New"
                          : "Edited"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copySnippet(item, "card")}
                        aria-label={`Copy promo text for ${item.title}`}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md border px-2.5 text-sm font-medium transition-colors ${
                          copied
                            ? "border-[#86EFAC] bg-[#0B2416] text-[#86EFAC]"
                            : "border-[#636370] bg-[#18181E] text-[#F4F4F6] hover:bg-[#2A2A32]"
                        }`}
                      >
                        {copied ? (
                          <CheckIcon className="w-4 h-4" />
                        ) : (
                          <CopyIcon className="w-4 h-4" />
                        )}
                        <span>{copied ? "Copied" : "Copy"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingSnippet(item);
                          setFormOpen(true);
                        }}
                        aria-label={`Edit snippet ${item.title}`}
                        title="Edit"
                        className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-md border border-[#2A2A32] bg-[#09090B] text-[#BDBDC7] hover:border-[#636370] hover:text-[#F4F4F6]"
                      >
                        <EditIcon className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete snippet ${item.title}`}
                        title="Delete"
                        className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-md border border-[#2A2A32] bg-[#09090B] text-[#BDBDC7] hover:border-[#EF4444] hover:text-[#FCA5A5]"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <SnippetFormModal
        open={formOpen}
        editingSnippet={editingSnippet}
        onClose={() => {
          setFormOpen(false);
          setEditingSnippet(null);
        }}
        onSaved={(saved, isNew) => {
          setSnippets((prev) => {
            if (isNew) return [saved, ...prev];
            return prev.map((item) => (item.id === saved.id ? saved : item));
          });
          onNotify(
            isNew
              ? `Added "${saved.title}" to ${saved.category}.`
              : `Saved changes to "${saved.title}".`
          );
        }}
      />

      <SnippetBulkModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        onCreated={(created, skipped) => {
          if (created.length > 0) {
            setSnippets((prev) => [...created, ...prev]);
          }
          const addedLabel = `${created.length} ${
            created.length === 1 ? "snippet" : "snippets"
          } added`;
          onNotify(
            skipped > 0
              ? `${addedLabel}, ${skipped} skipped as duplicate or invalid.`
              : `${addedLabel}.`
          );
        }}
      />

      <dialog
        ref={deleteDialogRef}
        onClose={() => setDeleteTarget(null)}
        onClick={(event) => {
          if (event.target === deleteDialogRef.current) setDeleteTarget(null);
        }}
        aria-labelledby="snippet-delete-title"
        className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
      >
        {deleteTarget && (
          <div className="p-5 sm:p-6 space-y-4">
            <h2
              id="snippet-delete-title"
              className="text-base font-semibold text-[#F4F4F6]"
            >
              Delete snippet &ldquo;{deleteTarget.title}&rdquo;?
            </h2>
            <p className="text-sm text-[#BDBDC7] leading-relaxed">
              The promo text, its {deleteTarget.copyCount}{" "}
              {deleteTarget.copyCount === 1 ? "copy" : "copies"} counter, and its
              copy history will be removed permanently from Upstash Redis.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-4 py-2 text-sm font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteSnippet}
                className="min-h-11 rounded-md border border-[#EF4444] bg-[#2A0E11] px-4 py-2 text-sm font-semibold text-[#FCA5A5] hover:bg-[#3B1217] disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
