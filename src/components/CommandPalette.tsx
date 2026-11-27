"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type { LinkItem } from "@/lib/types";
import {
  CloseIcon,
  CopyIcon,
  ExternalIcon,
  PinIcon,
  PlusIcon,
  PulseIcon,
  SearchIcon,
} from "./Icons";

interface CommandPaletteProps {
  open: boolean;
  links: LinkItem[];
  appBaseUrl: string;
  onClose: () => void;
  onCopyText: (text: string, label: string) => void;
  onCreateNew: () => void;
  onBulkPing: () => void;
}

type PaletteEntry =
  | { kind: "link"; item: LinkItem }
  | {
      kind: "command";
      id: string;
      label: string;
      hint: string;
      action: () => void;
    };

export function CommandPalette({
  open,
  links,
  appBaseUrl,
  onClose,
  onCopyText,
  onCreateNew,
  onBulkPing,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setQuery("");
      setActiveIndex(0);
      if (!dialog.open) {
        dialog.showModal();
      }
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();

    const matchedLinks: PaletteEntry[] = links
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q) ||
          `/go/${item.slug}`.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.note.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .slice(0, 30)
      .map((item) => ({ kind: "link", item }));

    const quickCommands: PaletteEntry[] = (
      [
        {
          kind: "command" as const,
          id: "cmd-new-link",
          label: "Add New Link",
          hint: "Alt+N",
          action: () => {
            onClose();
            onCreateNew();
          },
        },
        {
          kind: "command" as const,
          id: "cmd-ping-all",
          label: "Check Uptime for All URLs",
          hint: "Bulk Ping",
          action: () => {
            onClose();
            onBulkPing();
          },
        },
      ] satisfies PaletteEntry[]
    ).filter((cmd) => !q || cmd.label.toLowerCase().includes(q));

    return [...matchedLinks, ...quickCommands];
  }, [links, query, onClose, onCreateNew, onBulkPing]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      `[data-palette-idx="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  function activateEntry(entry: PaletteEntry | undefined) {
    if (!entry) return;
    if (entry.kind === "command") {
      entry.action();
      return;
    }
    window.open(`/go/${entry.item.slug}`, "_blank", "noopener,noreferrer");
    onClose();
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (entries.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % entries.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
    } else if (event.key === "Enter") {
      const target = event.target as HTMLElement;
      // Let explicit secondary buttons inside a row handle their own Enter key.
      if (target.tagName === "BUTTON") return;
      event.preventDefault();
      activateEntry(entries[activeIndex]);
    }
  }

  const activeEntry = entries[activeIndex];
  const activeOptionId = activeEntry
    ? activeEntry.kind === "link"
      ? `palette-opt-${activeEntry.item.id}`
      : `palette-opt-${activeEntry.id}`
    : undefined;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-label="Command Palette quick link search"
      className="mx-auto mt-[8dvh] w-[calc(100%-1.5rem)] max-w-2xl rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
    >
      <div onKeyDown={handleKeyDown} className="flex flex-col max-h-[80dvh]">
        <div className="flex items-center gap-3 border-b border-[#2A2A32] px-4 py-2.5">
          <SearchIcon className="w-4 h-4 text-[#9494A1] shrink-0" />
          <label htmlFor="command-palette-input" className="sr-only">
            Search links by title, URL, slug, category, or tag
          </label>
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={activeOptionId}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, URL, /go/slug, category, or #tag..."
            className="w-full min-h-11 bg-transparent text-sm text-[#F4F4F6] placeholder:text-[#9494A1] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Palette"
            className="inline-flex items-center justify-center min-w-11 min-h-11 -mr-2 rounded-md text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#18181E]"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div
          ref={listRef}
          id="command-palette-listbox"
          role="listbox"
          aria-label="Search results and commands"
          className="overflow-y-auto p-2 space-y-1"
        >
          {entries.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-[#9494A1]">
              No links matched &ldquo;{query}&rdquo;.
            </div>
          ) : (
            entries.map((entry, idx) => {
              const isSelected = idx === activeIndex;
              const optionId =
                entry.kind === "link"
                  ? `palette-opt-${entry.item.id}`
                  : `palette-opt-${entry.id}`;

              if (entry.kind === "command") {
                return (
                  <div
                    key={entry.id}
                    id={optionId}
                    role="option"
                    aria-selected={isSelected}
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => entry.action()}
                    className={`flex items-center justify-between gap-3 min-h-11 rounded-md px-3 py-2.5 text-sm ${
                      isSelected
                        ? "bg-[#18181E] border border-[#636370] text-[#F4F4F6]"
                        : "border border-transparent text-[#BDBDC7]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {entry.id === "cmd-new-link" ? (
                        <PlusIcon className="w-4 h-4 text-[#F4F4F6]" />
                      ) : (
                        <PulseIcon className="w-4 h-4 text-[#F4F4F6]" />
                      )}
                      <span className="font-medium">{entry.label}</span>
                    </div>
                    <kbd className="rounded border border-[#2A2A32] bg-[#09090B] px-2 py-0.5 font-mono text-xs text-[#9494A1]">
                      {entry.hint}
                    </kbd>
                  </div>
                );
              }

              const { item } = entry;
              const shortUrl = `${appBaseUrl}/go/${item.slug}`;

              return (
                <div
                  key={item.id}
                  id={optionId}
                  role="option"
                  aria-selected={isSelected}
                  data-palette-idx={idx}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => activateEntry(entry)}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md px-3 py-2.5 ${
                    isSelected
                      ? "bg-[#18181E] border border-[#636370]"
                      : "border border-transparent hover:bg-[#18181E]/60"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {item.pinned && (
                        <PinIcon filled className="w-3.5 h-3.5 text-[#F4F4F6]" />
                      )}
                      <span className="text-sm font-medium text-[#F4F4F6] truncate">
                        {item.title}
                      </span>
                      <span className="rounded border border-[#2A2A32] bg-[#09090B] px-1.5 py-0.5 text-[11px] text-[#BDBDC7]">
                        {item.category}
                      </span>
                      <span className="font-mono text-xs text-[#9494A1]">
                        /go/{item.slug}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-[#9494A1] truncate mt-0.5">
                      {item.url}
                    </p>
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onCopyText(
                          shortUrl,
                          `Copied shortlink /go/${item.slug}`
                        )
                      }
                      aria-label={`Copy shortlink for ${item.title}`}
                      className="inline-flex items-center gap-1 min-h-11 rounded border border-[#636370] bg-[#111115] px-2.5 text-xs font-mono text-[#F4F4F6] hover:bg-[#2A2A32]"
                    >
                      <CopyIcon className="w-3.5 h-3.5" />
                      <span>/go</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCopyText(item.url, `Copied URL for "${item.title}"`)
                      }
                      aria-label={`Copy original URL for ${item.title}`}
                      className="inline-flex items-center gap-1 min-h-11 rounded border border-[#636370] bg-[#111115] px-2.5 text-xs text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#2A2A32]"
                    >
                      <CopyIcon className="w-3.5 h-3.5" />
                      <span>URL</span>
                    </button>
                    <a
                      href={`/go/${item.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onClose()}
                      aria-label={`Open ${item.title} in a new tab`}
                      className="inline-flex items-center justify-center min-w-11 min-h-11 rounded border border-[#636370] bg-[#111115] text-[#F4F4F6] hover:bg-[#2A2A32]"
                    >
                      <ExternalIcon className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2A32] px-4 py-2 text-xs text-[#9494A1]">
          <span>Navigate: Up/Down arrows · Enter to open · Esc to close</span>
          <span className="font-mono">
            {entries.length} {entries.length === 1 ? "item" : "items"}
          </span>
        </div>
      </div>
    </dialog>
  );
}
