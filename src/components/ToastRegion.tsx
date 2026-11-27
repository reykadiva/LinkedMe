"use client";

import { CheckIcon, CloseIcon } from "./Icons";

export interface ToastItem {
  id: string;
  message: string;
  tone: "neutral" | "error";
}

interface ToastRegionProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === "error" ? "alert" : "status"}
          className={`pointer-events-auto flex items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 shadow-lg transition-opacity ${
            toast.tone === "error"
              ? "bg-[#2A0E11] border-[#EF4444] text-[#FCA5A5]"
              : "bg-[#18181E] border-[#636370] text-[#F4F4F6]"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {toast.tone === "neutral" && (
              <CheckIcon className="w-4 h-4 shrink-0 text-[#86EFAC]" />
            )}
            <span className="text-sm leading-snug break-words">
              {toast.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="inline-flex items-center justify-center min-w-11 min-h-11 -my-1.5 -mr-2 rounded text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#2A2A32]/60"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
