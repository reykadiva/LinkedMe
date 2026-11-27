"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { CloseIcon, DownloadIcon, UploadIcon } from "./Icons";

interface BackupModalProps {
  open: boolean;
  totalLinks: number;
  onClose: () => void;
  onImported: (message: string) => void;
}

export function BackupModal({
  open,
  totalLinks,
  onClose,
  onImported,
}: BackupModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [jsonText, setJsonText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setError(null);
      setLoading(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError(null);
    try {
      const content = await file.text();
      setJsonText(content);
    } catch {
      setError("Failed to read the selected JSON file.");
    }
  }

  async function handleImport() {
    if (!jsonText.trim() || loading) return;
    setLoading(true);
    setError(null);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      setError("Invalid JSON syntax. Check brackets and quotes and try again.");
      setLoading(false);
      return;
    }

    const linksPayload = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { links?: unknown }).links)
        ? (parsed as { links: unknown[] }).links
        : null;

    if (!linksPayload) {
      setError(
        "JSON must be an array of links or a LinkedMe backup object with a 'links' property."
      );
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ links: linksPayload, mode }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        imported?: number;
        invalidCount?: number;
        total?: number;
        error?: string;
      };

      if (!response.ok) {
        setError(data.error || "Failed to import JSON backup.");
        setLoading(false);
        return;
      }

      const invalidNote =
        data.invalidCount && data.invalidCount > 0
          ? ` (${data.invalidCount} skipped)`
          : "";

      setJsonText("");
      setFileName(null);
      onImported(
        `Restored ${data.imported ?? 0} link${data.imported === 1 ? "" : "s"}${invalidNote}. Total active: ${data.total ?? 0}.`
      );
      onClose();
    } catch {
      setError("Unable to reach the server while importing the backup.");
      setLoading(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="backup-modal-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
    >
      <div className="max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-[#2A2A32] pb-4">
          <div>
            <h2
              id="backup-modal-title"
              className="text-lg font-semibold text-[#F4F4F6]"
            >
              Backup &amp; Restore JSON
            </h2>
            <p className="text-xs text-[#9494A1] mt-0.5">
              Export all links locally or restore your collection from a JSON backup.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup dialog"
            className="inline-flex items-center justify-center min-w-11 min-h-11 -mr-2 rounded-md text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#18181E]"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <section className="rounded-md border border-[#2A2A32] bg-[#18181E] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-[#F4F4F6]">
              Export Active Data ({totalLinks}{" "}
              {totalLinks === 1 ? "link" : "links"})
            </h3>
            <p className="text-xs text-[#BDBDC7] mt-0.5">
              Download a full snapshot including click stats and uptime check history.
            </p>
          </div>
          <a
            href="/api/backup"
            download
            className="inline-flex items-center justify-center gap-2 min-h-11 shrink-0 rounded-md border border-[#636370] bg-[#111115] px-4 py-2 text-sm font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
          >
            <DownloadIcon className="w-4 h-4" />
            <span>Download JSON</span>
          </a>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-medium text-[#F4F4F6]">
            Import from JSON File or Text
          </h3>

          <div>
            <label
              htmlFor="backup-file-input"
              className="block text-xs font-medium text-[#BDBDC7] mb-1.5"
            >
              Choose a .json file
            </label>
            <input
              id="backup-file-input"
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelect}
              className="block w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-xs text-[#BDBDC7] file:mr-3 file:rounded file:border-0 file:bg-[#F4F4F6] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#09090B]"
            />
            {fileName && (
              <p className="mt-1 font-mono text-xs text-[#9494A1]">
                Selected file: {fileName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="backup-json-textarea"
              className="block text-xs font-medium text-[#BDBDC7] mb-1.5"
            >
              Or paste raw JSON directly
            </label>
            <textarea
              id="backup-json-textarea"
              rows={4}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder='{"links": [{"title": "API", "url": "https://...", "slug": "api", "category": "Project"}]}'
              className="w-full rounded-md border border-[#636370] bg-[#18181E] p-3 font-mono text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-[#BDBDC7] mb-1">
              Restore Mode
            </legend>
            <label className="flex items-start gap-3 min-h-11 rounded-md border border-[#2A2A32] bg-[#18181E] px-3.5 py-2.5">
              <input
                type="radio"
                name="import-mode"
                value="merge"
                checked={mode === "merge"}
                onChange={() => setMode("merge")}
                className="mt-1 w-4 h-4 accent-[#F4F4F6]"
              />
              <span className="text-xs leading-relaxed text-[#F4F4F6]">
                <strong className="block font-medium">Merge</strong>
                <span className="text-[#BDBDC7]">
                  Adds new links and updates matching slugs without deleting existing records.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 min-h-11 rounded-md border border-[#2A2A32] bg-[#18181E] px-3.5 py-2.5">
              <input
                type="radio"
                name="import-mode"
                value="replace"
                checked={mode === "replace"}
                onChange={() => setMode("replace")}
                className="mt-1 w-4 h-4 accent-[#F4F4F6]"
              />
              <span className="text-xs leading-relaxed text-[#F4F4F6]">
                <strong className="block font-medium">Replace All</strong>
                <span className="text-[#BDBDC7]">
                  Clears all existing links in Redis and replaces them with this backup.
                </span>
              </span>
            </label>
          </fieldset>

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
              Close
            </button>
            <button
              type="button"
              disabled={loading || !jsonText.trim()}
              onClick={handleImport}
              className="inline-flex items-center justify-center gap-2 min-h-11 rounded-md bg-[#F4F4F6] px-5 py-2 text-sm font-semibold text-[#09090B] hover:bg-white disabled:bg-[#2A2A32] disabled:text-[#9494A1]"
            >
              <UploadIcon className="w-4 h-4" />
              <span>{loading ? "Importing..." : "Run Import"}</span>
            </button>
          </div>
        </section>
      </div>
    </dialog>
  );
}
