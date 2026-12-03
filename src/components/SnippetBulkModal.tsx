"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  SNIPPET_CATEGORIES,
  type SnippetCategory,
  type SnippetItem,
} from "@/lib/types";
import { splitSnippetBlocks } from "@/lib/validation";
import { CloseIcon } from "./Icons";

interface SnippetBulkModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (created: SnippetItem[], skipped: number) => void;
}

export function SnippetBulkModal({
  open,
  onClose,
  onCreated,
}: SnippetBulkModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [raw, setRaw] = useState("");
  const [category, setCategory] = useState<SnippetCategory>("ArkPrem");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setRaw("");
      setCategory("ArkPrem");
      setError(null);
      setSubmitting(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const blockCount = useMemo(() => splitSnippetBlocks(raw).length, [raw]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (blockCount === 0) {
      setError("Paste at least one block of promo text first.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/snippets/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw, category }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        snippets?: SnippetItem[];
        skipped?: number;
        error?: string;
      };

      if (!response.ok || !data.snippets) {
        setError(data.error || "Failed to add pasted snippets.");
        setSubmitting(false);
        return;
      }

      onCreated(data.snippets, data.skipped ?? 0);
      onClose();
    } catch {
      setError("Unable to reach the server while adding pasted snippets.");
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      aria-labelledby="snippet-bulk-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-2xl rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
    >
      <div className="max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#2A2A32] pb-4 mb-5">
          <div className="min-w-0">
            <h2
              id="snippet-bulk-title"
              className="text-lg font-semibold text-[#F4F4F6]"
            >
              Bulk Add Promo Snippets
            </h2>
            <p className="text-xs text-[#9494A1] mt-0.5 leading-relaxed">
              Paste many variations at once. A line holding only{" "}
              <code className="rounded bg-[#18181E] px-1 py-0.5 font-mono text-[11px] text-[#F4F4F6]">
                ---
              </code>{" "}
              splits the text into separate snippets.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk add dialog"
            className="inline-flex items-center justify-center min-w-11 min-h-11 -mr-2 shrink-0 rounded-md text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#18181E]"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="snippet-bulk-category"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Category Tag For This Batch
            </label>
            <select
              id="snippet-bulk-category"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as SnippetCategory)
              }
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6]"
            >
              {SNIPPET_CATEGORIES.map((option) => (
                <option key={option} value={option} className="bg-[#111115]">
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label
                htmlFor="snippet-bulk-raw"
                className="block text-sm font-medium text-[#F4F4F6]"
              >
                Pasted Promo Text
              </label>
              <span
                aria-live="polite"
                className="font-mono text-xs text-[#9494A1]"
              >
                {blockCount} {blockCount === 1 ? "snippet" : "snippets"} detected
              </span>
            </div>
            <textarea
              id="snippet-bulk-raw"
              rows={12}
              value={raw}
              onChange={(event) => setRaw(event.target.value)}
              placeholder={
                "First promo variation goes here.\n---\nSecond promo variation goes here.\n---\nThird promo variation goes here."
              }
              className="w-full rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2.5 text-sm leading-relaxed text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
            <p className="mt-1.5 text-xs leading-relaxed text-[#9494A1]">
              The first line of each block becomes its short title. Duplicate text
              already saved is skipped automatically.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#EF4444] bg-[#2A0E11] px-3.5 py-2.5 text-sm text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2 border-t border-[#2A2A32]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-4 py-2 text-sm font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || blockCount === 0}
              className="min-h-11 rounded-md bg-[#F4F4F6] px-5 py-2 text-sm font-semibold text-[#09090B] hover:bg-white active:bg-[#D4D4DC] disabled:bg-[#2A2A32] disabled:text-[#9494A1]"
            >
              {submitting
                ? "Adding..."
                : blockCount === 1
                  ? "Add 1 Snippet"
                  : `Add ${blockCount} Snippets`}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
