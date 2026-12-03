"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  SNIPPET_CATEGORIES,
  type SnippetCategory,
  type SnippetItem,
} from "@/lib/types";
import { SNIPPET_CONTENT_MAX, SNIPPET_TITLE_MAX } from "@/lib/validation";
import { CloseIcon } from "./Icons";

interface SnippetFormModalProps {
  open: boolean;
  editingSnippet: SnippetItem | null;
  onClose: () => void;
  onSaved: (saved: SnippetItem, isNew: boolean) => void;
}

export function SnippetFormModal({
  open,
  editingSnippet,
  onClose,
  onSaved,
}: SnippetFormModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<SnippetCategory>("ArkPrem");
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (editingSnippet) {
        setTitle(editingSnippet.title);
        setCategory(editingSnippet.category);
        setContent(editingSnippet.content);
      } else {
        setTitle("");
        setCategory("ArkPrem");
        setContent("");
      }
      setError(null);
      setSubmitting(false);

      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, editingSnippet]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (!content.trim()) {
      setError("Promo text cannot be empty.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const endpoint = editingSnippet
        ? `/api/snippets/${encodeURIComponent(editingSnippet.id)}`
        : "/api/snippets";
      const response = await fetch(endpoint, {
        method: editingSnippet ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          category,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        snippet?: SnippetItem;
        error?: string;
      };

      if (!response.ok || !data.snippet) {
        setError(data.error || "Failed to save snippet.");
        setSubmitting(false);
        return;
      }

      onSaved(data.snippet, !editingSnippet);
      onClose();
    } catch {
      setError("Unable to reach the server while saving the snippet.");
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
      aria-labelledby="snippet-modal-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-xl rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
    >
      <div className="max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-[#2A2A32] pb-4 mb-5">
          <div className="min-w-0">
            <h2
              id="snippet-modal-title"
              className="text-lg font-semibold text-[#F4F4F6]"
            >
              {editingSnippet ? "Edit Promo Snippet" : "New Promo Snippet"}
            </h2>
            <p className="text-xs text-[#9494A1] mt-0.5 leading-relaxed">
              Keep one promo variation per snippet so every card stays copy ready.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close snippet form dialog"
            className="inline-flex items-center justify-center min-w-11 min-h-11 -mr-2 shrink-0 rounded-md text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#18181E]"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="snippet-field-title"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Short Title
            </label>
            <input
              id="snippet-field-title"
              type="text"
              maxLength={SNIPPET_TITLE_MAX}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. ArkPrem invite, second wave"
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
            <p className="mt-1 font-mono text-xs text-[#9494A1]">
              Leave empty to reuse the first line of the promo text.
            </p>
          </div>

          <div>
            <label
              htmlFor="snippet-field-category"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Category Tag
            </label>
            <select
              id="snippet-field-category"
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
            <label
              htmlFor="snippet-field-content"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Promo Text
            </label>
            <textarea
              id="snippet-field-content"
              required
              rows={7}
              maxLength={SNIPPET_CONTENT_MAX}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={"Write the promo variation exactly as you will paste it.\nLine breaks and emoji are preserved when copied."}
              className="w-full rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2.5 text-sm leading-relaxed text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
            <p className="mt-1 font-mono text-xs text-[#9494A1]">
              {content.length} / {SNIPPET_CONTENT_MAX} characters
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

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-[#2A2A32]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-4 py-2 text-sm font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 rounded-md bg-[#F4F4F6] px-5 py-2 text-sm font-semibold text-[#09090B] hover:bg-white active:bg-[#D4D4DC] disabled:bg-[#2A2A32] disabled:text-[#9494A1]"
            >
              {submitting
                ? "Saving..."
                : editingSnippet
                  ? "Save Changes"
                  : "Save Snippet"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
