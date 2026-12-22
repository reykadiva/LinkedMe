"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatCurrency,
  getTodayDateInput,
  PAYMENT_GATEWAY_PRESETS,
} from "@/lib/invoice-utils";
import type { CurrencyFormat, InvoiceItem } from "@/lib/types";
import { CheckIcon, CloseIcon } from "./Icons";

interface MarkPaidModalProps {
  invoice: InvoiceItem | null;
  currencyFormat: CurrencyFormat;
  onClose: () => void;
  onPaid: (updated: InvoiceItem) => void;
}

export function MarkPaidModal({
  invoice,
  currencyFormat,
  onClose,
  onPaid,
}: MarkPaidModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState(getTodayDateInput());
  const [gateway, setGateway] = useState<string>(PAYMENT_GATEWAY_PRESETS[0]);
  const [transactionId, setTransactionId] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (invoice) {
      setDate(getTodayDateInput());
      setGateway(PAYMENT_GATEWAY_PRESETS[0]);
      setTransactionId("");
      setAmount(String(invoice.balance > 0 ? invoice.balance : invoice.total));
      setError(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [invoice]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice) return;

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Payment amount must be greater than zero.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const res = await fetch(`/api/invoices/${invoice.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          gateway: gateway.trim(),
          transactionId: transactionId.trim(),
          amount: numAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to record payment.");
        return;
      }
      onPaid(data.invoice);
      onClose();
    } catch {
      setError("Network error while recording payment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="mark-paid-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
    >
      {invoice && (
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="mark-paid-title"
                className="text-base font-semibold text-[#F4F4F6]"
              >
                Mark Invoice #{invoice.number} as Paid
              </h2>
              <p className="text-xs text-[#9494A1] mt-1">
                Remaining balance:{" "}
                <span className="font-mono text-[#F4F4F6]">
                  {formatCurrency(invoice.balance, currencyFormat)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Mark as Paid modal"
              className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-md border border-[#2A2A32] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6]"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#EF4444] bg-[#2A0E11] px-3 py-2 text-xs text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="mark-paid-date"
              className="block text-xs font-medium text-[#BDBDC7] mb-1"
            >
              Transaction Date
            </label>
            <input
              id="mark-paid-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6]"
            />
          </div>

          <div>
            <label
              htmlFor="mark-paid-gateway"
              className="block text-xs font-medium text-[#BDBDC7] mb-1"
            >
              Gateway
            </label>
            <input
              id="mark-paid-gateway"
              type="text"
              required
              value={gateway}
              onChange={(e) => setGateway(e.target.value)}
              placeholder="e.g. QRIS (ShopeePay)"
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {PAYMENT_GATEWAY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGateway(preset)}
                  className={`min-h-8 rounded border px-2.5 py-1 text-xs transition-colors ${
                    gateway === preset
                      ? "border-[#F2AC34] bg-[#261E07] text-[#FDE047]"
                      : "border-[#2A2A32] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="mark-paid-txid"
              className="block text-xs font-medium text-[#BDBDC7] mb-1"
            >
              Transaction ID
            </label>
            <input
              id="mark-paid-txid"
              type="text"
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              placeholder="Optional reference or receipt ID"
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 font-mono text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
            />
          </div>

          <div>
            <label
              htmlFor="mark-paid-amount"
              className="block text-xs font-medium text-[#BDBDC7] mb-1"
            >
              Amount
            </label>
            <input
              id="mark-paid-amount"
              type="number"
              min="0.01"
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 font-mono text-sm text-[#F4F4F6]"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-4 py-2 text-sm font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md bg-[#22C55E] px-4 py-2 text-sm font-semibold text-[#052E16] hover:bg-[#4ADE80] disabled:opacity-50"
            >
              <CheckIcon className="w-4 h-4" />
              <span>{saving ? "Recording..." : "Record Payment"}</span>
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
