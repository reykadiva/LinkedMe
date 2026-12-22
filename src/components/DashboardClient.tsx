"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  LINK_CATEGORIES,
  type InvoiceClient,
  type InvoiceItem,
  type InvoiceSettings,
  type LinkCategory,
  type LinkItem,
  type LinkStatusCheck,
  type PingState,
  type SnippetItem,
  type SortField,
  type SortOrder,
} from "@/lib/types";
import { ArchieLogo } from "./ArchieLogo";
import { BackupModal } from "./BackupModal";
import { CommandPalette } from "./CommandPalette";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  EditIcon,
  ExternalIcon,
  LogoutIcon,
  PinIcon,
  PlusIcon,
  PulseIcon,
  SearchIcon,
  TrashIcon,
} from "./Icons";
import { InvoicesPanel } from "./InvoicesPanel";
import { LinkFormModal } from "./LinkFormModal";
import { SnippetsPanel } from "./SnippetsPanel";
import { ToastRegion, type ToastItem } from "./ToastRegion";

interface DashboardClientProps {
  initialLinks: LinkItem[];
  initialError: string | null;
  configuredBaseUrl: string;
  initialSnippets: SnippetItem[];
  initialSnippetsError: string | null;
  initialInvoices: InvoiceItem[];
  initialInvoiceSettings: InvoiceSettings;
  initialInvoiceClients: InvoiceClient[];
  initialNextInvoiceNumber: string;
  initialInvoicesError: string | null;
}

type DashboardTab = "links" | "snippets" | "invoices";

function formatRelativeTimestamp(iso: string | null): string {
  if (!iso) return "Never accessed";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Never accessed";

  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}d ago`;

  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(parsed));
}

function StatusBadge({ check }: { check: LinkStatusCheck | null }) {
  if (!check || check.state === "unchecked") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#2A2A32] bg-[#18181E] px-2 py-0.5 font-mono text-[11px] text-[#9494A1]">
        <span>Unchecked</span>
      </span>
    );
  }

  if (check.state === "online") {
    return (
      <span
        title={`Checked: ${new Date(check.checkedAt).toLocaleString("en-US")}`}
        className="inline-flex items-center gap-1.5 rounded border border-[#22C55E] bg-[#0B2416] px-2 py-0.5 font-mono text-[11px] text-[#86EFAC]"
      >
        <span
          className="w-1.5 h-1.5 rounded-full bg-[#86EFAC]"
          aria-hidden="true"
        />
        <span>
          Online
          {check.statusCode ? ` · ${check.statusCode}` : ""}
          {check.latencyMs !== null ? ` · ${check.latencyMs}ms` : ""}
        </span>
      </span>
    );
  }

  if (check.state === "slow") {
    return (
      <span
        title={`Checked: ${new Date(check.checkedAt).toLocaleString("en-US")}`}
        className="inline-flex items-center gap-1.5 rounded border border-[#EAB308] bg-[#261E07] px-2 py-0.5 font-mono text-[11px] text-[#FDE047]"
      >
        <span
          className="w-1.5 h-1.5 rounded-sm bg-[#FDE047]"
          aria-hidden="true"
        />
        <span>
          Slow
          {check.statusCode ? ` · ${check.statusCode}` : ""}
          {check.latencyMs !== null ? ` · ${check.latencyMs}ms` : ""}
        </span>
      </span>
    );
  }

  return (
    <span
      title={check.error || "URL did not return a healthy response"}
      className="inline-flex items-center gap-1.5 rounded border border-[#EF4444] bg-[#2A0E11] px-2 py-0.5 font-mono text-[11px] text-[#FCA5A5]"
    >
      <span
        className="w-1.5 h-1.5 rotate-45 bg-[#FCA5A5]"
        aria-hidden="true"
      />
      <span>
        Down
        {check.statusCode
          ? ` · ${check.statusCode}`
          : check.error
            ? ` · ${check.error}`
            : ""}
        {check.latencyMs !== null ? ` · ${check.latencyMs}ms` : ""}
      </span>
    </span>
  );
}

export function DashboardClient({
  initialLinks,
  initialError,
  configuredBaseUrl,
  initialSnippets,
  initialSnippetsError,
  initialInvoices,
  initialInvoiceSettings,
  initialInvoiceClients,
  initialNextInvoiceNumber,
  initialInvoicesError,
}: DashboardClientProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<DashboardTab>("links");
  const [links, setLinks] = useState<LinkItem[]>(initialLinks);
  const [snippets, setSnippets] = useState<SnippetItem[]>(initialSnippets);
  const [invoices, setInvoices] = useState<InvoiceItem[]>(initialInvoices);
  const [invoiceSettings, setInvoiceSettings] = useState<InvoiceSettings>(
    initialInvoiceSettings
  );
  const [invoiceClients, setInvoiceClients] = useState<InvoiceClient[]>(
    initialInvoiceClients
  );
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState<string>(
    initialNextInvoiceNumber
  );
  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [refreshing, setRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | LinkCategory>(
    "ALL"
  );
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"ALL" | PingState>("ALL");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>("updatedAt");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<LinkItem | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LinkItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [pingingIds, setPingingIds] = useState<Set<string>>(new Set());
  const [bulkPinging, setBulkPinging] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Record<DashboardTab, HTMLButtonElement | null>>({
    links: null,
    snippets: null,
    invoices: null,
  });

  function selectTab(tab: DashboardTab) {
    setActiveTab(tab);
    tabRefs.current[tab]?.focus();
  }

  function handleTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    tab: DashboardTab
  ) {
    const order: DashboardTab[] = ["links", "snippets", "invoices"];
    const idx = order.indexOf(tab);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectTab(order[(idx + 1) % order.length]);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectTab(order[(idx - 1 + order.length) % order.length]);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      selectTab("links");
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      selectTab("invoices");
    }
  }

  const [runtimeOrigin, setRuntimeOrigin] = useState(configuredBaseUrl);
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setRuntimeOrigin(
        configuredBaseUrl && !configuredBaseUrl.includes("localhost")
          ? configuredBaseUrl.replace(/\/+$/, "")
          : window.location.origin
      );
    }
  }, [configuredBaseUrl]);

  const pushToast = useCallback(
    (message: string, tone: ToastItem["tone"] = "neutral") => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshLinks = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/links", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as {
        links?: LinkItem[];
        error?: string;
      };

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      if (!response.ok || !data.links) {
        setLoadError(data.error || "Failed to reload links from Redis.");
      } else {
        setLinks(data.links);
      }
    } catch {
      setLoadError("Unable to reach the server to load links.");
    } finally {
      setRefreshing(false);
    }
  }, [router]);

  const handleCopy = useCallback(
    async (value: string, toastLabel: string, feedbackKey?: string) => {
      try {
        await navigator.clipboard.writeText(value);
        if (feedbackKey) {
          setCopiedKey(feedbackKey);
          window.setTimeout(() => {
            setCopiedKey((prev) => (prev === feedbackKey ? null : prev));
          }, 1600);
        }
        pushToast(toastLabel, "neutral");
      } catch {
        pushToast("Failed to copy text to browser clipboard.", "error");
      }
    },
    [pushToast]
  );

  const handlePingSingle = useCallback(
    async (id: string) => {
      setPingingIds((prev) => new Set(prev).add(id));
      try {
        const response = await fetch("/api/ping", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: [id] }),
        });
        const data = (await response.json().catch(() => ({}))) as {
          links?: LinkItem[];
          error?: string;
        };
        if (!response.ok || !data.links?.[0]) {
          pushToast(data.error || "Failed to check URL status.", "error");
          return;
        }
        const updated = data.links[0];
        setLinks((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        const stateLabel =
          updated.lastCheck?.state === "online"
            ? "Online"
            : updated.lastCheck?.state === "slow"
              ? "Slow"
              : "Down";
        pushToast(
          `${updated.title}: ${stateLabel}${
            updated.lastCheck?.latencyMs !== null &&
            updated.lastCheck?.latencyMs !== undefined
              ? ` (${updated.lastCheck.latencyMs}ms)`
              : ""
          }`
        );
      } catch {
        pushToast("Failed to run ping check.", "error");
      } finally {
        setPingingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [pushToast]
  );

  const handleBulkPing = useCallback(async () => {
    if (bulkPinging || links.length === 0) return;
    setBulkPinging(true);
    try {
      const response = await fetch("/api/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await response.json().catch(() => ({}))) as {
        links?: LinkItem[];
        error?: string;
      };
      if (!response.ok || !data.links) {
        pushToast(data.error || "Failed to run bulk uptime check.", "error");
        return;
      }

      const byId = new Map(data.links.map((item) => [item.id, item]));
      setLinks((prev) => prev.map((item) => byId.get(item.id) ?? item));

      const onlineCount = data.links.filter(
        (l) => l.lastCheck?.state === "online"
      ).length;
      const slowCount = data.links.filter(
        (l) => l.lastCheck?.state === "slow"
      ).length;
      const downCount = data.links.filter(
        (l) => l.lastCheck?.state === "down"
      ).length;

      pushToast(
        `Checked ${data.links.length} URL${data.links.length === 1 ? "" : "s"}: ${onlineCount} Online, ${slowCount} Slow, ${downCount} Down.`
      );
    } catch {
      pushToast("Connection interrupted during bulk uptime check.", "error");
    } finally {
      setBulkPinging(false);
    }
  }, [bulkPinging, links.length, pushToast]);

  async function handleTogglePin(item: LinkItem) {
    const nextPinned = !item.pinned;
    setLinks((prev) =>
      prev.map((entry) =>
        entry.id === item.id ? { ...entry, pinned: nextPinned } : entry
      )
    );

    try {
      const response = await fetch(
        `/api/links/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pinned: nextPinned }),
        }
      );
      const data = (await response.json().catch(() => ({}))) as {
        link?: LinkItem;
        error?: string;
      };
      if (!response.ok || !data.link) {
        setLinks((prev) =>
          prev.map((entry) =>
            entry.id === item.id ? { ...entry, pinned: item.pinned } : entry
          )
        );
        pushToast(data.error || "Failed to update pin status.", "error");
        return;
      }
      setLinks((prev) =>
        prev.map((entry) => (entry.id === data.link!.id ? data.link! : entry))
      );
      pushToast(
        nextPinned ? `Pinned "${item.title}".` : `Unpinned "${item.title}".`
      );
    } catch {
      setLinks((prev) =>
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, pinned: item.pinned } : entry
        )
      );
      pushToast("Failed to update pin on the server.", "error");
    }
  }

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (deleteTarget) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [deleteTarget]);

  async function confirmDeleteLink() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const response = await fetch(
        `/api/links/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        pushToast(data.error || "Failed to delete link.", "error");
        setDeleting(false);
        return;
      }
      const removedTitle = deleteTarget.title;
      setLinks((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      setDeleting(false);
      pushToast(`Deleted "${removedTitle}".`);
    } catch {
      pushToast("Unable to reach the server while deleting the link.", "error");
      setDeleting(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  }

  // Global keyboard shortcuts: Ctrl+K / Cmd+K for Command Palette, Alt+N for New Link.
  useEffect(() => {
    function onWindowKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setFormOpen(false);
        setBackupOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (event.altKey && event.key.toLowerCase() === "n") {
        const target = event.target as HTMLElement | null;
        const isTyping =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT");
        if (!isTyping) {
          event.preventDefault();
          setPaletteOpen(false);
          setEditingLink(null);
          setFormOpen(true);
        }
      }
    }

    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, []);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: links.length };
    for (const cat of LINK_CATEGORIES) counts[cat] = 0;
    for (const item of links) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [links]);

  const allTags = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const item of links) {
      for (const tag of item.tags) {
        const key = tag.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { label: tag, count: 1 });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [links]);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matching = links.filter((item) => {
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) {
        return false;
      }
      if (pinnedOnly && !item.pinned) {
        return false;
      }
      if (statusFilter !== "ALL") {
        const itemState: PingState = item.lastCheck?.state ?? "unchecked";
        if (itemState !== statusFilter) return false;
      }
      if (selectedTag) {
        const hasTag = item.tags.some(
          (t) => t.toLowerCase() === selectedTag.toLowerCase()
        );
        if (!hasTag) return false;
      }
      if (q) {
        const hit =
          item.title.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.note.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });

    matching.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;

      let cmp = 0;
      if (sortField === "title") {
        cmp = a.title.localeCompare(b.title, "en");
      } else if (sortField === "clicks") {
        cmp = (a.clicks || 0) - (b.clicks || 0);
      } else if (sortField === "lastAccessedAt") {
        const tA = a.lastAccessedAt ? Date.parse(a.lastAccessedAt) : 0;
        const tB = b.lastAccessedAt ? Date.parse(b.lastAccessedAt) : 0;
        cmp = tA - tB;
      } else if (sortField === "createdAt") {
        cmp = Date.parse(a.createdAt) - Date.parse(b.createdAt);
      } else {
        cmp = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
      }

      return sortOrder === "asc" ? cmp : -cmp;
    });

    return matching;
  }, [
    links,
    searchQuery,
    selectedCategory,
    pinnedOnly,
    statusFilter,
    selectedTag,
    sortField,
    sortOrder,
  ]);

  const summaryCounts = useMemo(() => {
    let pinned = 0;
    let online = 0;
    let down = 0;
    for (const item of links) {
      if (item.pinned) pinned++;
      if (item.lastCheck?.state === "online") online++;
      if (item.lastCheck?.state === "down") down++;
    }
    return { total: links.length, pinned, online, down };
  }, [links]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedCategory !== "ALL" ||
    pinnedOnly ||
    statusFilter !== "ALL" ||
    selectedTag !== null;

  function resetAllFilters() {
    setSearchQuery("");
    setSelectedCategory("ALL");
    setPinnedOnly(false);
    setStatusFilter("ALL");
    setSelectedTag(null);
  }

  return (
    <div className="print-root-shell min-h-dvh flex flex-col bg-[#09090B] text-[#F4F4F6]">
      <header className="sticky top-0 z-30 border-b border-[#2A2A32] bg-[#09090B]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-sm text-[#9494A1]">/go</span>
              <span className="text-lg font-semibold tracking-tight text-[#F4F4F6]">
                LinkedMe
              </span>
            </div>
            <span className="hidden md:inline-block h-4 w-px bg-[#2A2A32]" />
            <p className="hidden md:block font-mono text-xs text-[#9494A1]">
              {activeTab === "snippets" ? (
                <>
                  {snippets.length}{" "}
                  {snippets.length === 1 ? "snippet" : "snippets"} saved
                </>
              ) : activeTab === "invoices" ? (
                <>
                  {invoices.length}{" "}
                  {invoices.length === 1 ? "invoice" : "invoices"} ·{" "}
                  {invoiceSettings.issuerName}
                </>
              ) : (
                <>
                  {summaryCounts.total}{" "}
                  {summaryCounts.total === 1 ? "link" : "links"} ·{" "}
                  {summaryCounts.pinned} pinned · {summaryCounts.online} online
                  {summaryCounts.down > 0 ? ` · ${summaryCounts.down} down` : ""}
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeTab === "links" && (
              <>
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="inline-flex items-center gap-2.5 min-h-11 rounded-md border border-[#636370] bg-[#111115] px-3 text-sm text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#18181E]"
                >
                  <SearchIcon className="w-4 h-4 text-[#9494A1]" />
                  <span className="hidden sm:inline">Quick search</span>
                  <kbd className="rounded border border-[#2A2A32] bg-[#09090B] px-1.5 py-0.5 font-mono text-[11px] text-[#9494A1]">
                    Ctrl+K
                  </kbd>
                </button>

                <button
                  type="button"
                  disabled={bulkPinging || links.length === 0}
                  onClick={handleBulkPing}
                  className="inline-flex items-center gap-2 min-h-11 rounded-md border border-[#636370] bg-[#111115] px-3 text-sm text-[#F4F4F6] hover:bg-[#18181E] disabled:opacity-50"
                >
                  <PulseIcon className="w-4 h-4" />
                  <span className="hidden lg:inline">
                    {bulkPinging ? "Checking..." : "Check All URLs"}
                  </span>
                  <span className="lg:hidden font-mono text-xs">
                    {bulkPinging ? "Ping..." : "Ping"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setBackupOpen(true)}
                  className="inline-flex items-center gap-2 min-h-11 rounded-md border border-[#636370] bg-[#111115] px-3 text-sm text-[#F4F4F6] hover:bg-[#18181E]"
                >
                  <DownloadIcon className="w-4 h-4" />
                  <span className="hidden md:inline">Backup</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingLink(null);
                    setFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-11 rounded-md bg-[#F4F4F6] px-3.5 text-sm font-semibold text-[#09090B] hover:bg-white active:bg-[#D4D4DC]"
                >
                  <PlusIcon className="w-4 h-4" />
                  <span>New Link</span>
                </button>
              </>
            )}
            <div className="hidden sm:inline-flex items-center gap-2 min-h-11 rounded-md border border-[#2A2A32] bg-[#111115] px-3 text-xs text-[#BDBDC7]">
              <ArchieLogo
                variant="dark"
                size={16}
                logoDataUrl={invoiceSettings.logoDataUrl}
              />
              <span className="font-medium text-[#F4F4F6]">
                {invoiceSettings.issuerName}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out of admin session"
              title="Sign out"
              className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-md border border-[#636370] bg-[#111115] text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#18181E]"
            >
              <LogoutIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="border-b border-[#2A2A32] bg-[#111115]">
        <div
          role="tablist"
          aria-label="Dashboard sections"
          className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1"
        >
          <button
            type="button"
            role="tab"
            id="tab-links"
            aria-selected={activeTab === "links"}
            aria-controls="panel-links"
            tabIndex={activeTab === "links" ? 0 : -1}
            ref={(node) => {
              tabRefs.current.links = node;
            }}
            onClick={() => setActiveTab("links")}
            onKeyDown={(event) => handleTabKeyDown(event, "links")}
            className={`inline-flex items-center gap-1.5 min-h-11 px-3 text-sm border-b-2 -mb-px transition-colors ${
              activeTab === "links"
                ? "border-[#F4F4F6] text-[#F4F4F6] font-medium"
                : "border-transparent text-[#9494A1] hover:text-[#BDBDC7]"
            }`}
          >
            <span>Links</span>
            <span className="font-mono text-xs opacity-70">{links.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-snippets"
            aria-selected={activeTab === "snippets"}
            aria-controls="panel-snippets"
            tabIndex={activeTab === "snippets" ? 0 : -1}
            ref={(node) => {
              tabRefs.current.snippets = node;
            }}
            onClick={() => setActiveTab("snippets")}
            onKeyDown={(event) => handleTabKeyDown(event, "snippets")}
            className={`inline-flex items-center gap-1.5 min-h-11 px-3 text-sm border-b-2 -mb-px transition-colors ${
              activeTab === "snippets"
                ? "border-[#F4F4F6] text-[#F4F4F6] font-medium"
                : "border-transparent text-[#9494A1] hover:text-[#BDBDC7]"
            }`}
          >
            <span>Snippets</span>
            <span className="font-mono text-xs opacity-70">
              {snippets.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-invoices"
            aria-selected={activeTab === "invoices"}
            aria-controls="panel-invoices"
            tabIndex={activeTab === "invoices" ? 0 : -1}
            ref={(node) => {
              tabRefs.current.invoices = node;
            }}
            onClick={() => setActiveTab("invoices")}
            onKeyDown={(event) => handleTabKeyDown(event, "invoices")}
            className={`inline-flex items-center gap-1.5 min-h-11 px-3 text-sm border-b-2 -mb-px transition-colors ${
              activeTab === "invoices"
                ? "border-[#F2AC34] text-[#F4F4F6] font-medium"
                : "border-transparent text-[#9494A1] hover:text-[#BDBDC7]"
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full bg-[#F2AC34]"
              aria-hidden="true"
            />
            <span>Invoices</span>
            <span className="font-mono text-xs opacity-70">
              {invoices.length}
            </span>
          </button>
        </div>
      </div>

      {activeTab === "links" ? (
        <div
          role="tabpanel"
          id="panel-links"
          aria-labelledby="tab-links"
          tabIndex={-1}
          className="flex flex-col flex-1"
        >
          <nav
            aria-label="Category, status, tag filters, and sorting"
            className="border-b border-[#2A2A32] bg-[#111115]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={selectedCategory === "ALL"}
                  onClick={() => setSelectedCategory("ALL")}
                  className={`inline-flex items-center gap-1.5 min-h-11 rounded-md px-3 text-xs font-medium border transition-colors ${
                    selectedCategory === "ALL"
                      ? "bg-[#F4F4F6] text-[#09090B] border-[#F4F4F6]"
                      : "bg-[#18181E] text-[#BDBDC7] border-[#636370] hover:text-[#F4F4F6]"
                  }`}
                >
                  <span>All</span>
                  <span className="font-mono opacity-80">{categoryCounts.ALL}</span>
                </button>

                {LINK_CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(cat)}
                      className={`inline-flex items-center gap-1.5 min-h-11 rounded-md px-3 text-xs font-medium border transition-colors ${
                        active
                          ? "bg-[#F4F4F6] text-[#09090B] border-[#F4F4F6]"
                          : "bg-[#18181E] text-[#BDBDC7] border-[#636370] hover:text-[#F4F4F6]"
                      }`}
                    >
                      <span>{cat}</span>
                      <span className="font-mono opacity-80">
                        {categoryCounts[cat] ?? 0}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-pressed={pinnedOnly}
                  onClick={() => setPinnedOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 min-h-11 rounded-md px-3 text-xs font-medium border transition-colors ${
                    pinnedOnly
                      ? "bg-[#F4F4F6] text-[#09090B] border-[#F4F4F6]"
                      : "bg-[#18181E] text-[#BDBDC7] border-[#636370] hover:text-[#F4F4F6]"
                  }`}
                >
                  <PinIcon filled={pinnedOnly} className="w-3.5 h-3.5" />
                  <span>Pinned</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-2 lg:col-span-5">
                  <label
                    htmlFor="directory-filter-input"
                    className="block text-xs font-medium text-[#BDBDC7] mb-1"
                  >
                    Keyword Filter
                  </label>
                  <div className="relative">
                    <SearchIcon className="w-4 h-4 text-[#9494A1] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="directory-filter-input"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by title, domain, /go/slug, or note..."
                      className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] pl-10 pr-3.5 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
                    />
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <label
                    htmlFor="status-filter-select"
                    className="block text-xs font-medium text-[#BDBDC7] mb-1"
                  >
                    Uptime Status
                  </label>
                  <select
                    id="status-filter-select"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as "ALL" | PingState)
                    }
                    className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6]"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="online">Online (&lt; 800ms)</option>
                    <option value="slow">Slow (&gt;= 800ms)</option>
                    <option value="down">Down / Error</option>
                    <option value="unchecked">Unchecked</option>
                  </select>
                </div>

                <div className="lg:col-span-4 flex gap-2">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="sort-field-select"
                      className="block text-xs font-medium text-[#BDBDC7] mb-1"
                    >
                      Sort By
                    </label>
                    <select
                      id="sort-field-select"
                      value={sortField}
                      onChange={(e) => setSortField(e.target.value as SortField)}
                      className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6]"
                    >
                      <option value="updatedAt">Last Updated</option>
                      <option value="createdAt">Created Date</option>
                      <option value="clicks">Total Clicks</option>
                      <option value="lastAccessedAt">Last Accessed</option>
                      <option value="title">Title (A to Z)</option>
                    </select>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#BDBDC7] mb-1">
                      Order
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
                      }
                      aria-label={`Toggle sort order, currently ${
                        sortOrder === "desc" ? "descending" : "ascending"
                      }`}
                      className="min-w-14 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 font-mono text-xs text-[#F4F4F6] hover:bg-[#2A2A32]"
                    >
                      {sortOrder === "desc" ? "DESC" : "ASC"}
                    </button>
                  </div>
                </div>
              </div>

              {allTags.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <span className="font-mono text-xs text-[#9494A1] mr-1">
                    Tags:
                  </span>
                  {allTags.map((tag) => {
                    const active =
                      selectedTag?.toLowerCase() === tag.label.toLowerCase();
                    return (
                      <button
                        key={tag.label}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setSelectedTag(active ? null : tag.label)
                        }
                        className={`inline-flex items-center gap-1 min-h-11 rounded-md px-2.5 font-mono text-xs border ${
                          active
                            ? "bg-[#F4F4F6] text-[#09090B] border-[#F4F4F6] font-medium"
                            : "bg-[#09090B] text-[#BDBDC7] border-[#2A2A32] hover:border-[#636370] hover:text-[#F4F4F6]"
                        }`}
                      >
                        <span>#{tag.label}</span>
                        <span className="opacity-75">({tag.count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8"
          >
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-5">
              <h1 className="text-xl font-semibold tracking-tight text-[#F4F4F6]">
                Link Directory &amp; Project Bookmarks
              </h1>
              <div className="flex items-center gap-3">
                <p className="font-mono text-xs text-[#9494A1]">
                  Showing {filteredLinks.length} of {links.length}{" "}
                  {links.length === 1 ? "link" : "links"}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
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
                  Upstash Redis storage is not ready
                </h2>
                <p className="text-sm leading-relaxed mb-4">{loadError}</p>
                <button
                  type="button"
                  onClick={refreshLinks}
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
                Syncing links with Upstash Redis...
              </div>
            )}

            {!loadError && links.length === 0 ? (
              <section className="rounded-lg border border-[#2A2A32] bg-[#111115] px-6 py-14 text-center max-w-xl mx-auto my-6">
                <h2 className="text-lg font-semibold text-[#F4F4F6] mb-2">
                  Your LinkedMe directory is empty
                </h2>
                <p className="text-sm text-[#BDBDC7] leading-relaxed mb-6">
                  Store project repositories, server panels, database dashboards, or internal docs alongside custom /go/[slug] shortlinks in one place.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLink(null);
                      setFormOpen(true);
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 rounded-md bg-[#F4F4F6] px-5 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-white"
                  >
                    <PlusIcon className="w-4 h-4" />
                    <span>Add First Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupOpen(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-5 py-2.5 text-sm font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
                  >
                    <DownloadIcon className="w-4 h-4" />
                    <span>Import JSON Backup</span>
                  </button>
                </div>
              </section>
            ) : !loadError && filteredLinks.length === 0 ? (
              <section className="rounded-lg border border-[#2A2A32] bg-[#111115] px-6 py-12 text-center max-w-lg mx-auto my-6">
                <h2 className="text-base font-semibold text-[#F4F4F6] mb-1.5">
                  No links match the active filters
                </h2>
                <p className="text-sm text-[#BDBDC7] mb-5">
                  Adjust your search query, category, uptime status, or selected tag.
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="min-h-11 rounded-md bg-[#F4F4F6] px-4 py-2 text-sm font-semibold text-[#09090B] hover:bg-white"
                >
                  Reset All Filters
                </button>
              </section>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredLinks.map((item) => {
                  const shortUrl = `${runtimeOrigin}/go/${item.slug}`;
                  const isPinging = pingingIds.has(item.id) || bulkPinging;
                  const shortCopied = copiedKey === `short-${item.id}`;
                  const rawCopied = copiedKey === `raw-${item.id}`;

                  return (
                    <article
                      key={item.id}
                      className={`flex flex-col justify-between rounded-lg border bg-[#111115] p-4 sm:p-5 transition-colors ${
                        item.pinned
                          ? "border-[#9494A1]"
                          : "border-[#2A2A32] hover:border-[#636370]"
                      }`}
                    >
                      <div className="min-w-0 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded border border-[#2A2A32] bg-[#18181E] px-2 py-0.5 text-xs font-medium text-[#BDBDC7]">
                              {item.category}
                            </span>
                            {item.pinned && (
                              <span className="inline-flex items-center gap-1 rounded border border-[#636370] bg-[#18181E] px-2 py-0.5 text-[11px] font-medium text-[#F4F4F6]">
                                <PinIcon filled className="w-3 h-3" />
                                <span>Pinned</span>
                              </span>
                            )}
                          </div>
                          <StatusBadge check={item.lastCheck} />
                        </div>

                        <div className="min-w-0">
                          <h2 className="text-base font-semibold text-[#F4F4F6] leading-snug break-words">
                            <a
                              href={`/go/${item.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                window.setTimeout(() => {
                                  refreshLinks();
                                }, 900);
                              }}
                              className="inline-flex items-center gap-1.5 hover:underline underline-offset-4"
                            >
                              <span>{item.title}</span>
                              <ExternalIcon className="w-3.5 h-3.5 text-[#9494A1] shrink-0" />
                            </a>
                          </h2>

                          <p
                            title={item.url}
                            className="font-mono text-xs text-[#9494A1] truncate mt-1"
                          >
                            {item.url}
                          </p>
                          <p className="font-mono text-xs text-[#BDBDC7] truncate mt-0.5">
                            /go/{item.slug}
                          </p>
                        </div>

                        {item.note && (
                          <p className="text-sm text-[#BDBDC7] leading-relaxed line-clamp-2 break-words">
                            {item.note}
                          </p>
                        )}

                        {item.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {item.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded border border-[#2A2A32] bg-[#09090B] px-2 py-0.5 font-mono text-[11px] text-[#BDBDC7]"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-[#2A2A32] space-y-3">
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#9494A1]">
                          <span>
                            {item.clicks} {item.clicks === 1 ? "click" : "clicks"}
                          </span>
                          <span>
                            Last: {formatRelativeTimestamp(item.lastAccessedAt)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                shortUrl,
                                `Copied shortlink /go/${item.slug}`,
                                `short-${item.id}`
                              )
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-2.5 font-mono text-xs text-[#F4F4F6] hover:bg-[#2A2A32]"
                          >
                            {shortCopied ? (
                              <CheckIcon className="w-3.5 h-3.5 text-[#86EFAC]" />
                            ) : (
                              <CopyIcon className="w-3.5 h-3.5" />
                            )}
                            <span>/go/{item.slug.slice(0, 10)}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                item.url,
                                `Copied URL for "${item.title}"`,
                                `raw-${item.id}`
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs font-medium text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#2A2A32]"
                          >
                            {rawCopied ? (
                              <CheckIcon className="w-3.5 h-3.5 text-[#86EFAC]" />
                            ) : (
                              <CopyIcon className="w-3.5 h-3.5" />
                            )}
                            <span>URL</span>
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            disabled={isPinging}
                            onClick={() => handlePingSingle(item.id)}
                            aria-label={`Check HTTP status for ${item.title}`}
                            title="Check HTTP status"
                            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md border border-[#2A2A32] bg-[#09090B] px-2.5 text-xs text-[#BDBDC7] hover:border-[#636370] hover:text-[#F4F4F6] disabled:opacity-50"
                          >
                            <PulseIcon className="w-3.5 h-3.5" />
                            <span>{isPinging ? "Pinging..." : "Ping"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTogglePin(item)}
                            aria-label={
                              item.pinned
                                ? `Unpin ${item.title}`
                                : `Pin ${item.title}`
                            }
                            aria-pressed={item.pinned}
                            title={item.pinned ? "Unpin" : "Pin to top"}
                            className={`inline-flex items-center justify-center min-w-11 min-h-11 rounded-md border ${
                              item.pinned
                                ? "border-[#F4F4F6] bg-[#F4F4F6] text-[#09090B]"
                                : "border-[#2A2A32] bg-[#09090B] text-[#BDBDC7] hover:border-[#636370] hover:text-[#F4F4F6]"
                            }`}
                          >
                            <PinIcon filled={item.pinned} className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingLink(item);
                              setFormOpen(true);
                            }}
                            aria-label={`Edit link ${item.title}`}
                            title="Edit"
                            className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-md border border-[#2A2A32] bg-[#09090B] text-[#BDBDC7] hover:border-[#636370] hover:text-[#F4F4F6]"
                          >
                            <EditIcon className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            aria-label={`Delete link ${item.title}`}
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
        </div>
      ) : activeTab === "snippets" ? (
        <div
          role="tabpanel"
          id="panel-snippets"
          aria-labelledby="tab-snippets"
          tabIndex={-1}
          className="flex flex-col flex-1"
        >
          <SnippetsPanel
            snippets={snippets}
            setSnippets={setSnippets}
            initialError={initialSnippetsError}
            onNotify={pushToast}
          />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="panel-invoices"
          aria-labelledby="tab-invoices"
          tabIndex={-1}
          className="flex flex-col flex-1"
        >
          <InvoicesPanel
            invoices={invoices}
            setInvoices={setInvoices}
            settings={invoiceSettings}
            setSettings={setInvoiceSettings}
            clients={invoiceClients}
            setClients={setInvoiceClients}
            nextInvoiceNumber={nextInvoiceNumber}
            setNextInvoiceNumber={setNextInvoiceNumber}
            initialError={initialInvoicesError}
            onNotify={pushToast}
          />
        </div>
      )}

      <footer className="border-t border-[#2A2A32] bg-[#09090B] mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#9494A1]">
          <span>
            LinkedMe · Personal Link Hub &amp; Project Bookmark Manager
          </span>
          <span className="font-mono">
            Shortcuts: Ctrl+K (Command Palette) · Alt+N (New Link)
          </span>
        </div>
      </footer>

      <CommandPalette
        open={paletteOpen}
        links={links}
        appBaseUrl={runtimeOrigin}
        onClose={() => setPaletteOpen(false)}
        onCopyText={(val, label) => handleCopy(val, label)}
        onCreateNew={() => {
          setEditingLink(null);
          setFormOpen(true);
        }}
        onBulkPing={handleBulkPing}
      />

      <LinkFormModal
        open={formOpen}
        editingLink={editingLink}
        appBaseUrl={runtimeOrigin}
        onClose={() => {
          setFormOpen(false);
          setEditingLink(null);
        }}
        onSaved={(saved, isNew) => {
          setLinks((prev) => {
            if (isNew) return [saved, ...prev];
            return prev.map((item) => (item.id === saved.id ? saved : item));
          });
          pushToast(
            isNew
              ? `Added "${saved.title}" (/go/${saved.slug}).`
              : `Saved changes to "${saved.title}".`
          );
        }}
      />

      <BackupModal
        open={backupOpen}
        totalLinks={links.length}
        onClose={() => setBackupOpen(false)}
        onImported={(message) => {
          pushToast(message);
          refreshLinks();
        }}
      />

      <dialog
        ref={deleteDialogRef}
        onClose={() => setDeleteTarget(null)}
        onClick={(e) => {
          if (e.target === deleteDialogRef.current) setDeleteTarget(null);
        }}
        aria-labelledby="delete-dialog-title"
        className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
      >
        {deleteTarget && (
          <div className="p-5 sm:p-6 space-y-4">
            <h2
              id="delete-dialog-title"
              className="text-base font-semibold text-[#F4F4F6]"
            >
              Delete link &ldquo;{deleteTarget.title}&rdquo;?
            </h2>
            <p className="text-sm text-[#BDBDC7] leading-relaxed">
              The shortlink{" "}
              <code className="rounded bg-[#18181E] px-1.5 py-0.5 font-mono text-xs text-[#F4F4F6]">
                /go/{deleteTarget.slug}
              </code>{" "}
              will stop working and all data will be permanently removed from Upstash Redis.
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
                onClick={confirmDeleteLink}
                className="min-h-11 rounded-md border border-[#EF4444] bg-[#2A0E11] px-4 py-2 text-sm font-semibold text-[#FCA5A5] hover:bg-[#3B1217] disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        )}
      </dialog>

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
