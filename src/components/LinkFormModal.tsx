"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  LINK_CATEGORIES,
  type LinkCategory,
  type LinkItem,
} from "@/lib/types";
import { sanitizeSlugInput } from "@/lib/validation";
import { CloseIcon } from "./Icons";

interface LinkFormModalProps {
  open: boolean;
  editingLink: LinkItem | null;
  appBaseUrl: string;
  onClose: () => void;
  onSaved: (saved: LinkItem, isNew: boolean) => void;
}

function generateShortRandomSlug(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function LinkFormModal({
  open,
  editingLink,
  appBaseUrl,
  onClose,
  onSaved,
}: LinkFormModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState<LinkCategory>("Project");
  const [tagsInput, setTagsInput] = useState("");
  const [note, setNote] = useState("");
  const [pinned, setPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (editingLink) {
        setTitle(editingLink.title);
        setUrl(editingLink.url);
        setSlug(editingLink.slug);
        setSlugTouched(true);
        setCategory(editingLink.category);
        setTagsInput(editingLink.tags.join(", "));
        setNote(editingLink.note);
        setPinned(editingLink.pinned);
      } else {
        setTitle("");
        setUrl("");
        setSlug("");
        setSlugTouched(false);
        setCategory("Project");
        setTagsInput("");
        setNote("");
        setPinned(false);
      }
      setError(null);
      setSubmitting(false);

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, editingLink]);

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    if (!editingLink && !slugTouched) {
      setSlug(sanitizeSlugInput(nextTitle).slice(0, 40));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);

    const payload = {
      title: title.trim(),
      url: url.trim(),
      slug: slug.trim().toLowerCase(),
      category,
      tags: tagsInput,
      note: note.trim(),
      pinned,
    };

    try {
      const endpoint = editingLink
        ? `/api/links/${encodeURIComponent(editingLink.id)}`
        : "/api/links";
      const method = editingLink ? "PATCH" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => ({}))) as {
        link?: LinkItem;
        error?: string;
      };

      if (!response.ok || !data.link) {
        setError(data.error || "Failed to save link.");
        setSubmitting(false);
        return;
      }

      onSaved(data.link, !editingLink);
      onClose();
    } catch {
      setError("Unable to reach the server while saving the link.");
      setSubmitting(false);
    }
  }

  const parsedPreviewTags = tagsInput
    .split(",")
    .map((t) => t.trim().replace(/^#+/, ""))
    .filter(Boolean)
    .slice(0, 12);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="link-modal-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-xl rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
    >
      <div className="max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-[#2A2A32] pb-4 mb-5">
          <div>
            <h2
              id="link-modal-title"
              className="text-lg font-semibold text-[#F4F4F6]"
            >
              {editingLink ? "Edit Bookmark Link" : "Add New Link"}
            </h2>
            <p className="text-xs text-[#9494A1] mt-0.5">
              Save a destination URL with a custom /go/[slug] shortlink in Upstash Redis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close link form dialog"
            className="inline-flex items-center justify-center min-w-11 min-h-11 -mr-2 rounded-md text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#18181E]"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="field-title"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Title
            </label>
            <input
              id="field-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="e.g. Production API Gateway"
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
          </div>

          <div>
            <label
              htmlFor="field-url"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Destination URL
            </label>
            <input
              id="field-url"
              type="url"
              required
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.yourdomain.dev"
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2 font-mono text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="field-slug"
                  className="text-sm font-medium text-[#F4F4F6]"
                >
                  Custom Short Slug
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSlugTouched(true);
                    setSlug(generateShortRandomSlug());
                  }}
                  className="min-h-11 px-2 -my-2 font-mono text-xs text-[#BDBDC7] hover:text-[#F4F4F6] rounded"
                >
                  Random Slug
                </button>
              </div>
              <div className="flex items-center rounded-md border border-[#636370] bg-[#18181E] focus-within:outline-2 focus-within:outline-[#F4F4F6] focus-within:outline-offset-2">
                <span className="pl-3 pr-1 font-mono text-xs text-[#9494A1] select-none">
                  /go/
                </span>
                <input
                  id="field-slug"
                  type="text"
                  required
                  maxLength={64}
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(
                      e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, "")
                    );
                  }}
                  placeholder="api-prod"
                  className="w-full min-h-11 bg-transparent pr-3 py-2 font-mono text-sm text-[#F4F4F6] placeholder:text-[#9494A1] focus:outline-none"
                />
              </div>
              <p className="mt-1 font-mono text-xs text-[#9494A1] truncate">
                {appBaseUrl}/go/{slug || "..."}
              </p>
            </div>

            <div>
              <label
                htmlFor="field-category"
                className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
              >
                Category
              </label>
              <select
                id="field-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as LinkCategory)}
                className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6]"
              >
                {LINK_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} className="bg-[#111115]">
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="field-tags"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Tags (comma-separated)
            </label>
            <input
              id="field-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="nextjs, vercel, production"
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
            {parsedPreviewTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {parsedPreviewTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-[#2A2A32] bg-[#18181E] px-2 py-0.5 font-mono text-xs text-[#BDBDC7]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="field-note"
              className="block text-sm font-medium text-[#F4F4F6] mb-1.5"
            >
              Short Note (optional)
            </label>
            <textarea
              id="field-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Environment details, service port, or repository notes..."
              className="w-full rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
          </div>

          <label className="flex items-center gap-3 min-h-11 rounded-md border border-[#2A2A32] bg-[#18181E] px-3.5 py-2">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="w-4 h-4 accent-[#F4F4F6]"
            />
            <span className="text-sm text-[#F4F4F6]">
              Pin to top as a favorite link
            </span>
          </label>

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
                : editingLink
                  ? "Save Changes"
                  : "Save Link"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
