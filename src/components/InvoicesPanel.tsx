"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { downloadInvoicePdf } from "@/lib/invoice-pdf";
import {
  addDaysDateInput,
  computeInvoiceTotalsAndStatus,
  formatCurrency,
  formatPaymentAccountDestination,
  getTodayDateInput,
  normalizeLineItem,
  PAYMENT_GATEWAY_PRESETS,
} from "@/lib/invoice-utils";
import {
  INVOICE_STATUSES,
  type BankAccountInfo,
  type InvoiceClient,
  type InvoiceItem,
  type InvoiceLineItem,
  type InvoiceSettings,
  type InvoiceStatus,
  type InvoiceTransaction,
} from "@/lib/types";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  DownloadIcon,
  DuplicateIcon,
  EditIcon,
  PlusIcon,
  PrinterIcon,
  SearchIcon,
  SettingsIcon,
  TrashIcon,
} from "./Icons";
import { InvoicePaperPreview } from "./InvoicePaperPreview";
import { InvoiceSettingsModal } from "./InvoiceSettingsModal";
import { MarkPaidModal } from "./MarkPaidModal";

interface InvoicesPanelProps {
  invoices: InvoiceItem[];
  setInvoices: React.Dispatch<React.SetStateAction<InvoiceItem[]>>;
  settings: InvoiceSettings;
  setSettings: React.Dispatch<React.SetStateAction<InvoiceSettings>>;
  clients: InvoiceClient[];
  setClients: React.Dispatch<React.SetStateAction<InvoiceClient[]>>;
  nextInvoiceNumber: string;
  setNextInvoiceNumber: React.Dispatch<React.SetStateAction<string>>;
  initialError: string | null;
  onNotify: (msg: string) => void;
}

interface DraftInvoice {
  id: string | null;
  number: string;
  manualCancelled: boolean;
  showStatusRibbon: boolean;
  paymentAccountId: string | null;
  showBankAccount: boolean;
  bankAccountSnapshot: BankAccountInfo | null;
  invoiceDate: string;
  dueDate: string;
  clientId: string | null;
  clientName: string;
  clientAddress: string;
  items: InvoiceLineItem[];
  credit: number;
  transactions: InvoiceTransaction[];
}

const CUSTOM_GATEWAY_VALUE = "__CUSTOM__";

function getStatusBadgeClass(status: InvoiceStatus): string {
  switch (status) {
    case "PAID":
      return "border-[#22C55E] bg-[#0B2416] text-[#86EFAC]";
    case "PARTIAL":
      return "border-[#EAB308] bg-[#261E07] text-[#FDE047]";
    case "CANCELLED":
      return "border-[#636370] bg-[#18181E] text-[#BDBDC7]";
    case "UNPAID":
    default:
      return "border-[#EF4444] bg-[#2A0E11] text-[#FCA5A5]";
  }
}

function buildNewDraft(
  nextNumber: string,
  settings: InvoiceSettings
): DraftInvoice {
  const today = getTodayDateInput();
  const defaultAcc =
    settings.paymentAccounts?.find((a) => a.isDefault) ??
    settings.paymentAccounts?.[0] ??
    null;

  return {
    id: null,
    number: nextNumber,
    manualCancelled: false,
    showStatusRibbon: true,
    paymentAccountId: defaultAcc ? defaultAcc.id : null,
    showBankAccount: Boolean(defaultAcc),
    bankAccountSnapshot: defaultAcc
      ? {
          bankName: defaultAcc.bankName,
          accountName: defaultAcc.accountName,
          accountNumber: defaultAcc.accountNumber,
        }
      : null,
    invoiceDate: today,
    dueDate: addDaysDateInput(today, 14),
    clientId: null,
    clientName: "",
    clientAddress: "",
    items: [
      {
        id: crypto.randomUUID(),
        description: "",
        details: "",
        qty: 1,
        unitPrice: 0,
        amount: 0,
      },
    ],
    credit: 0,
    transactions: [],
  };
}

function draftFromInvoice(inv: InvoiceItem): DraftInvoice {
  return {
    id: inv.id,
    number: inv.number,
    manualCancelled: inv.manualCancelled,
    showStatusRibbon: inv.showStatusRibbon !== false,
    paymentAccountId: inv.paymentAccountId ?? null,
    showBankAccount: inv.showBankAccount !== false,
    bankAccountSnapshot: inv.bankAccountSnapshot
      ? { ...inv.bankAccountSnapshot }
      : null,
    invoiceDate: inv.invoiceDate,
    dueDate: inv.dueDate,
    clientId: inv.clientId,
    clientName: inv.clientName,
    clientAddress: inv.clientAddress,
    items: inv.items.map((item) => normalizeLineItem(item)),
    credit: inv.credit,
    transactions: inv.transactions.map((tx) => ({ ...tx })),
  };
}

export function InvoicesPanel({
  invoices,
  setInvoices,
  settings,
  setSettings,
  clients,
  setClients,
  nextInvoiceNumber,
  setNextInvoiceNumber,
  initialError,
  onNotify,
}: InvoicesPanelProps) {
  const [view, setView] = useState<"list" | "editor">("list");
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");
  const [zoom, setZoom] = useState<number>(100);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | InvoiceStatus>("ALL");
  const [errorBanner, setErrorBanner] = useState<string | null>(initialError);

  const [draft, setDraft] = useState<DraftInvoice>(() =>
    buildNewDraft(nextInvoiceNumber, settings)
  );
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [savingClient, setSavingClient] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [markPaidTarget, setMarkPaidTarget] = useState<InvoiceItem | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<InvoiceItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printInvoice, setPrintInvoice] = useState<InvoiceItem | null>(null);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (deleteTarget) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [deleteTarget]);

  const computedDraft = useMemo(
    () =>
      computeInvoiceTotalsAndStatus({
        items: draft.items,
        credit: draft.credit,
        transactions: draft.transactions,
        manualCancelled: draft.manualCancelled,
      }),
    [draft.items, draft.credit, draft.transactions, draft.manualCancelled]
  );

  const previewInvoice: InvoiceItem = useMemo(
    () => ({
      id: draft.id ?? "draft",
      number: draft.number || nextInvoiceNumber,
      status: computedDraft.status,
      manualCancelled: draft.manualCancelled,
      showStatusRibbon: draft.showStatusRibbon,
      paymentAccountId: draft.paymentAccountId,
      showBankAccount: draft.showBankAccount,
      bankAccountSnapshot: draft.bankAccountSnapshot,
      invoiceDate: draft.invoiceDate,
      dueDate: draft.dueDate,
      clientId: draft.clientId,
      clientName: draft.clientName,
      clientAddress: draft.clientAddress,
      items: draft.items,
      credit: draft.credit,
      transactions: draft.transactions,
      subTotal: computedDraft.subTotal,
      total: computedDraft.total,
      balance: computedDraft.balance,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [draft, computedDraft, nextInvoiceNumber]
  );

  const metrics = useMemo(() => {
    let unpaidCount = 0;
    let outstandingBalance = 0;
    let paidRevenue = 0;

    for (const inv of invoices) {
      if (inv.status === "UNPAID" || inv.status === "PARTIAL") {
        unpaidCount++;
        outstandingBalance += inv.balance;
      }
      if (inv.status === "PAID" || inv.status === "PARTIAL") {
        paidRevenue += inv.transactions.reduce((s, tx) => s + tx.amount, 0);
      }
    }
    return {
      totalCount: invoices.length,
      unpaidCount,
      outstandingBalance,
      paidRevenue,
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== "ALL" && inv.status !== statusFilter) return false;
      if (!q) return true;
      if (inv.number.toLowerCase().includes(q)) return true;
      if (inv.clientName.toLowerCase().includes(q)) return true;
      if (
        inv.items.some(
          (it) =>
            it.description.toLowerCase().includes(q) ||
            it.details.toLowerCase().includes(q)
        )
      ) {
        return true;
      }
      if (
        inv.transactions.some((tx) =>
          tx.transactionId.toLowerCase().includes(q)
        )
      ) {
        return true;
      }
      return false;
    });
  }, [invoices, searchQuery, statusFilter]);

  function openNewInvoice() {
    setDraft(buildNewDraft(nextInvoiceNumber, settings));
    setEditorError(null);
    setMobilePane("edit");
    setView("editor");
  }

  function openEditInvoice(inv: InvoiceItem) {
    setDraft(draftFromInvoice(inv));
    setEditorError(null);
    setMobilePane("edit");
    setView("editor");
  }

  async function saveDraft(): Promise<InvoiceItem | null> {
    setSaving(true);
    setEditorError(null);

    const payload = {
      number: draft.number.trim() || undefined,
      manualCancelled: draft.manualCancelled,
      showStatusRibbon: draft.showStatusRibbon,
      paymentAccountId: draft.paymentAccountId,
      showBankAccount: draft.showBankAccount,
      bankAccountSnapshot: draft.bankAccountSnapshot,
      invoiceDate: draft.invoiceDate,
      dueDate: draft.dueDate,
      clientId: draft.clientId,
      clientName: draft.clientName.trim(),
      clientAddress: draft.clientAddress.trim(),
      items: draft.items.map((item) => {
        const qty = Number(item.qty) > 0 ? Number(item.qty) : 1;
        const unitPrice = Number(item.unitPrice) >= 0 ? Number(item.unitPrice) : 0;
        return {
          id: item.id,
          description: item.description.trim(),
          details: item.details.trim(),
          qty,
          unitPrice,
          amount: Math.round(qty * unitPrice * 100) / 100,
        };
      }),
      credit: Number(draft.credit) || 0,
      transactions: draft.transactions.map((tx) => ({
        id: tx.id,
        date: tx.date,
        gateway: tx.gateway.trim(),
        destination: tx.destination?.trim() || undefined,
        transactionId: tx.transactionId.trim(),
        amount: Number(tx.amount) || 0,
      })),
    };

    try {
      const isEdit = Boolean(draft.id);
      const res = await fetch(
        isEdit ? `/api/invoices/${draft.id}` : "/api/invoices",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setEditorError(data?.error || "Failed to save invoice.");
        return null;
      }

      const saved: InvoiceItem = data.invoice;
      if (data.nextNumber) {
        setNextInvoiceNumber(data.nextNumber);
      }

      setInvoices((prev) => {
        const exists = prev.some((i) => i.id === saved.id);
        return exists
          ? prev.map((i) => (i.id === saved.id ? saved : i))
          : [saved, ...prev];
      });
      setDraft(draftFromInvoice(saved));
      onNotify(`Saved Invoice #${saved.number}.`);
      return saved;
    } catch {
      setEditorError("Network error while saving invoice.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveClientQuick() {
    if (!draft.clientName.trim()) {
      setEditorError("Enter a client name before saving to Saved Clients.");
      return;
    }
    setSavingClient(true);
    setEditorError(null);
    try {
      const res = await fetch("/api/invoices/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.clientName.trim(),
          address: draft.clientAddress.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditorError(data?.error || "Failed to save client.");
        return;
      }
      const created: InvoiceClient = data.client;
      setClients((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      setDraft((prev) => ({ ...prev, clientId: created.id }));
      onNotify(`Saved client "${created.name}".`);
    } catch {
      setEditorError("Network error while saving client.");
    } finally {
      setSavingClient(false);
    }
  }

  async function handleDuplicate(id: string) {
    setBusyId(id);
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/invoices/${id}/duplicate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data?.error || "Failed to duplicate invoice.");
        return;
      }
      const created: InvoiceItem = data.invoice;
      if (data.nextNumber) setNextInvoiceNumber(data.nextNumber);
      setInvoices((prev) => [created, ...prev]);
      onNotify(`Duplicated as Invoice #${created.number}.`);
      if (view === "editor") {
        setDraft(draftFromInvoice(created));
      }
    } catch {
      setErrorBanner("Network error while duplicating invoice.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownloadPdf(inv: InvoiceItem) {
    try {
      await downloadInvoicePdf(inv, settings);
      onNotify(`Downloaded Invoice-${inv.number}-${inv.status}.pdf.`);
    } catch {
      onNotify("Failed to generate PDF.");
    }
  }

  function handlePrintInvoice(inv: InvoiceItem) {
    setPrintInvoice(inv);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
      }, 60);
    });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/invoices/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setErrorBanner(data?.error || "Failed to delete invoice.");
        return;
      }
      setInvoices((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      onNotify(`Deleted Invoice #${deleteTarget.number}.`);
      if (draft.id === deleteTarget.id) {
        setView("list");
      }
      setDeleteTarget(null);
    } catch {
      setErrorBanner("Network error while deleting invoice.");
    } finally {
      setDeleting(false);
    }
  }

  function handleExportJson() {
    window.location.href = "/api/invoices/export";
  }

  function moveItem(index: number, direction: -1 | 1) {
    setDraft((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.items.length) return prev;
      const copy = [...prev.items];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return { ...prev, items: copy };
    });
  }

  const activePrintTarget =
    view === "editor" ? previewInvoice : printInvoice;

  return (
    <main id="main-content" className="flex-1">
      {/* Hidden print-only container when printing from list view */}
      {view === "list" && activePrintTarget && (
        <div className="hidden print:block">
          <InvoicePaperPreview
            invoice={activePrintTarget}
            settings={settings}
            zoom={100}
          />
        </div>
      )}

      {view === "list" ? (
        <div className="no-print max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
          {/* Summary Strip */}
          <section
            aria-label="Invoice summary"
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <div className="rounded-lg border border-[#2A2A32] bg-[#111115] px-4 py-3.5">
              <p className="text-xs text-[#9494A1]">Total Invoices</p>
              <p className="font-mono text-xl font-semibold text-[#F4F4F6] mt-1">
                {metrics.totalCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#2A2A32] bg-[#111115] px-4 py-3.5">
              <p className="text-xs text-[#9494A1]">
                Unpaid ({metrics.unpaidCount})
              </p>
              <p className="font-mono text-xl font-semibold text-[#FCA5A5] mt-1">
                {formatCurrency(
                  metrics.outstandingBalance,
                  settings.currencyFormat
                )}
              </p>
            </div>
            <div className="rounded-lg border border-[#2A2A32] bg-[#111115] px-4 py-3.5">
              <p className="text-xs text-[#9494A1]">Paid Revenue</p>
              <p className="font-mono text-xl font-semibold text-[#86EFAC] mt-1">
                {formatCurrency(metrics.paidRevenue, settings.currencyFormat)}
              </p>
            </div>
          </section>

          {/* Toolbar */}
          <section className="rounded-lg border border-[#2A2A32] bg-[#111115] p-4 space-y-3.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <SearchIcon className="w-4 h-4 text-[#9494A1] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Search invoices"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search invoice #, client, description, or TX ID..."
                  className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] pl-10 pr-3.5 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 text-sm text-[#F4F4F6] hover:bg-[#2A2A32]"
                >
                  <SettingsIcon className="w-4 h-4" />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 text-sm text-[#F4F4F6] hover:bg-[#2A2A32]"
                >
                  <DownloadIcon className="w-4 h-4" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={openNewInvoice}
                  className="inline-flex items-center gap-1.5 min-h-11 rounded-md bg-[#F2AC34] px-3.5 text-sm font-semibold text-[#09090B] hover:bg-[#F5BA4E]"
                >
                  <PlusIcon className="w-4 h-4" />
                  <span>Create Invoice</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(["ALL", ...INVOICE_STATUSES] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-10 rounded-md border px-3 text-xs font-medium transition-colors ${
                      active
                        ? "border-[#F2AC34] bg-[#261E07] text-[#FDE047]"
                        : "border-[#636370] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6]"
                    }`}
                  >
                    {st === "ALL" ? "All" : st}
                  </button>
                );
              })}
            </div>
          </section>

          {errorBanner && (
            <div
              role="alert"
              className="rounded-md border border-[#EF4444] bg-[#2A0E11] px-4 py-3 text-sm text-[#FCA5A5]"
            >
              {errorBanner}
            </div>
          )}

          {/* List / Empty States */}
          {invoices.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#2A2A32] bg-[#111115] p-10 text-center space-y-3">
              <p className="text-base font-medium text-[#F4F4F6]">
                No invoices yet
              </p>
              <p className="text-sm text-[#9494A1] max-w-md mx-auto">
                Create your first WHMCS-style invoice for {settings.issuerName} to preview A4 output, record payments, and export vector PDFs.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={openNewInvoice}
                  className="inline-flex items-center gap-1.5 min-h-11 rounded-md bg-[#F2AC34] px-4 text-sm font-semibold text-[#09090B] hover:bg-[#F5BA4E]"
                >
                  <PlusIcon className="w-4 h-4" />
                  <span>Create Invoice</span>
                </button>
              </div>
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="rounded-lg border border-[#2A2A32] bg-[#111115] p-8 text-center space-y-3">
              <p className="text-sm text-[#BDBDC7]">
                No invoices match the current search or status filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("ALL");
                }}
                className="min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3.5 text-xs font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInvoices.map((inv) => (
                <article
                  key={inv.id}
                  className="rounded-lg border border-[#2A2A32] bg-[#111115] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold text-[#F4F4F6]">
                        #{inv.number}
                      </span>
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${getStatusBadgeClass(
                          inv.status
                        )}`}
                      >
                        {inv.status}
                      </span>
                      <span className="text-sm font-medium text-[#F4F4F6] truncate">
                        {inv.clientName}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9494A1]">
                      <span>Invoice: {inv.invoiceDate}</span>
                      <span>Due: {inv.dueDate}</span>
                      <span>
                        Total:{" "}
                        <strong className="font-mono text-[#F4F4F6]">
                          {formatCurrency(inv.total, settings.currencyFormat)}
                        </strong>
                      </span>
                      <span>
                        Balance:{" "}
                        <strong className="font-mono text-[#BDBDC7]">
                          {formatCurrency(inv.balance, settings.currencyFormat)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditInvoice(inv)}
                      className="inline-flex items-center gap-1.5 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
                    >
                      <EditIcon className="w-3.5 h-3.5" />
                      <span>Preview / Edit</span>
                    </button>

                    {inv.balance > 0 && inv.status !== "CANCELLED" && (
                      <button
                        type="button"
                        onClick={() => setMarkPaidTarget(inv)}
                        className="inline-flex items-center gap-1.5 min-h-10 rounded-md border border-[#22C55E] bg-[#0B2416] px-3 text-xs font-medium text-[#86EFAC] hover:bg-[#103420]"
                      >
                        <CheckIcon className="w-3.5 h-3.5" />
                        <span>Mark as Paid</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === inv.id}
                      onClick={() => handleDuplicate(inv.id)}
                      className="inline-flex items-center gap-1.5 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#2A2A32] disabled:opacity-50"
                    >
                      <DuplicateIcon className="w-3.5 h-3.5" />
                      <span>Duplicate</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(inv)}
                      className="inline-flex items-center gap-1.5 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#2A2A32]"
                    >
                      <DownloadIcon className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePrintInvoice(inv)}
                      aria-label={`Print invoice ${inv.number}`}
                      className="inline-flex items-center justify-center min-w-10 min-h-10 rounded-md border border-[#636370] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6] hover:bg-[#2A2A32]"
                    >
                      <PrinterIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(inv)}
                      aria-label={`Delete invoice ${inv.number}`}
                      className="inline-flex items-center justify-center min-w-10 min-h-10 rounded-md border border-[#636370] bg-[#18181E] text-[#FCA5A5] hover:border-[#EF4444]"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Split-Screen Editor + Live Preview */
        <div className="print-preview-shell max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
          {/* Mobile Edit/Preview Toggle */}
          <div className="no-print lg:hidden flex items-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => setMobilePane("edit")}
              className={`flex-1 min-h-11 rounded-md border text-sm font-medium ${
                mobilePane === "edit"
                  ? "border-[#F2AC34] bg-[#261E07] text-[#FDE047]"
                  : "border-[#636370] bg-[#111115] text-[#BDBDC7]"
              }`}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("preview")}
              className={`flex-1 min-h-11 rounded-md border text-sm font-medium ${
                mobilePane === "preview"
                  ? "border-[#F2AC34] bg-[#261E07] text-[#FDE047]"
                  : "border-[#636370] bg-[#111115] text-[#BDBDC7]"
              }`}
            >
              Preview
            </button>
          </div>

          <div className="print-preview-shell grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Panel: Invoice Generator */}
            <section
              aria-label="Invoice Generator"
              className={`no-print lg:col-span-5 rounded-lg border border-[#2A2A32] bg-[#111115] overflow-hidden ${
                mobilePane === "preview" ? "hidden lg:block" : "block"
              }`}
            >
              <div className="border-b border-[#2A2A32] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setView("list")}
                    aria-label="Back to invoices list"
                    className="inline-flex items-center justify-center min-w-10 min-h-10 rounded-md border border-[#636370] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6]"
                  >
                    <ArrowLeftIcon className="w-4 h-4" />
                  </button>
                  <h2 className="text-sm font-semibold text-[#F4F4F6]">
                    Invoice Generator
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={saveDraft}
                    className="min-h-10 rounded-md bg-[#F4F4F6] px-3 text-xs font-semibold text-[#09090B] hover:bg-white disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save Invoice"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(previewInvoice)}
                    className="inline-flex items-center gap-1 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 text-xs text-[#F4F4F6] hover:bg-[#2A2A32]"
                  >
                    <DownloadIcon className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                  {draft.id && (
                    <button
                      type="button"
                      disabled={busyId === draft.id}
                      onClick={() => draft.id && handleDuplicate(draft.id)}
                      className="inline-flex items-center gap-1 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 text-xs text-[#BDBDC7] hover:text-[#F4F4F6]"
                    >
                      <DuplicateIcon className="w-3.5 h-3.5" />
                      <span>Duplicate</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 text-xs text-[#BDBDC7] hover:text-[#F4F4F6]"
                  >
                    <PrinterIcon className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-5">
                {editorError && (
                  <div
                    role="alert"
                    className="rounded-md border border-[#EF4444] bg-[#2A0E11] px-3 py-2 text-xs text-[#FCA5A5]"
                  >
                    {editorError}
                  </div>
                )}

                {/* Section 1: Invoice Info */}
                <div className="rounded-md border border-[#2A2A32] bg-[#09090B] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#F4F4F6]">
                      Invoice Info
                    </h3>
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${getStatusBadgeClass(
                          computedDraft.status
                        )}`}
                      >
                        {computedDraft.status}
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#BDBDC7]">
                        <input
                          type="checkbox"
                          checked={draft.showStatusRibbon}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              showStatusRibbon: e.target.checked,
                            }))
                          }
                          className="rounded border-[#636370]"
                        />
                        <span>Show Status Ribbon</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#BDBDC7]">
                        <input
                          type="checkbox"
                          checked={draft.manualCancelled}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              manualCancelled: e.target.checked,
                            }))
                          }
                          className="rounded border-[#636370]"
                        />
                        <span>Cancelled</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-[#1D1D24]">
                    <div>
                      <label
                        htmlFor="inv-payment-account"
                        className="block text-[11px] text-[#9494A1] mb-1"
                      >
                        Payment / Bank Account
                      </label>
                      <select
                        id="inv-payment-account"
                        value={draft.paymentAccountId ?? ""}
                        onChange={(e) => {
                          const selectedAcc = settings.paymentAccounts?.find(
                            (a) => a.id === e.target.value
                          );
                          if (selectedAcc) {
                            setDraft((prev) => ({
                              ...prev,
                              paymentAccountId: selectedAcc.id,
                              showBankAccount: true,
                              bankAccountSnapshot: {
                                bankName: selectedAcc.bankName,
                                accountName: selectedAcc.accountName,
                                accountNumber: selectedAcc.accountNumber,
                              },
                            }));
                          } else {
                            setDraft((prev) => ({
                              ...prev,
                              paymentAccountId: null,
                              bankAccountSnapshot: null,
                            }));
                          }
                        }}
                        className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 text-xs text-[#F4F4F6]"
                      >
                        <option value="">No bank account selected</option>
                        {(settings.paymentAccounts ?? []).map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end pb-1">
                      <label className="inline-flex items-center gap-2 min-h-10 text-xs text-[#BDBDC7]">
                        <input
                          type="checkbox"
                          checked={draft.showBankAccount}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              showBankAccount: e.target.checked,
                            }))
                          }
                          className="rounded border-[#636370]"
                        />
                        <span>Show Bank Account on Invoice</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label
                        htmlFor="inv-number"
                        className="block text-[11px] text-[#9494A1] mb-1"
                      >
                        Number
                      </label>
                      <input
                        id="inv-number"
                        type="text"
                        value={draft.number}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            number: e.target.value,
                          }))
                        }
                        className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F6]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="inv-date"
                        className="block text-[11px] text-[#9494A1] mb-1"
                      >
                        Invoice Date
                      </label>
                      <input
                        id="inv-date"
                        type="date"
                        value={draft.invoiceDate}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            invoiceDate: e.target.value,
                          }))
                        }
                        className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 text-xs text-[#F4F4F6]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="inv-due-date"
                        className="block text-[11px] text-[#9494A1] mb-1"
                      >
                        Due Date
                      </label>
                      <input
                        id="inv-due-date"
                        type="date"
                        value={draft.dueDate}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            dueDate: e.target.value,
                          }))
                        }
                        className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 text-xs text-[#F4F4F6]"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Client Details */}
                <div className="rounded-md border border-[#2A2A32] bg-[#09090B] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#F4F4F6]">
                      Client Details (Invoiced To)
                    </h3>
                    <button
                      type="button"
                      disabled={savingClient}
                      onClick={handleSaveClientQuick}
                      className="min-h-8 rounded border border-[#636370] bg-[#18181E] px-2.5 text-[11px] text-[#BDBDC7] hover:text-[#F4F4F6] disabled:opacity-50"
                    >
                      {savingClient ? "Saving..." : "Save to Clients"}
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor="inv-select-client"
                      className="block text-[11px] text-[#9494A1] mb-1"
                    >
                      Select Client
                    </label>
                    <select
                      id="inv-select-client"
                      value={draft.clientId ?? ""}
                      onChange={(e) => {
                        const selected = clients.find(
                          (c) => c.id === e.target.value
                        );
                        if (selected) {
                          setDraft((prev) => ({
                            ...prev,
                            clientId: selected.id,
                            clientName: selected.name,
                            clientAddress: selected.address,
                          }));
                        } else {
                          setDraft((prev) => ({ ...prev, clientId: null }));
                        }
                      }}
                      className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 text-xs text-[#F4F4F6]"
                    >
                      <option value="">Custom / Manual client</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="inv-client-name"
                      className="block text-[11px] text-[#9494A1] mb-1"
                    >
                      Client Name
                    </label>
                    <input
                      id="inv-client-name"
                      type="text"
                      value={draft.clientName}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          clientName: e.target.value,
                        }))
                      }
                      placeholder="Full name or company"
                      className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="inv-client-address"
                      className="block text-[11px] text-[#9494A1] mb-1"
                    >
                      Address
                    </label>
                    <textarea
                      id="inv-client-address"
                      rows={3}
                      value={draft.clientAddress}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          clientAddress: e.target.value,
                        }))
                      }
                      placeholder="Street address, city, postal code, country"
                      className="w-full rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-2 text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
                    />
                  </div>
                </div>

                {/* Section 3: Line Items */}
                <div className="rounded-md border border-[#2A2A32] bg-[#09090B] p-3.5 space-y-3">
                  <h3 className="text-xs font-semibold text-[#F4F4F6]">
                    Line Items (Description | Qty | Unit Price | Total)
                  </h3>

                  <div className="space-y-3">
                    {draft.items.map((item, idx) => {
                      const lineTotal =
                        Math.round(
                          (item.qty > 0 ? item.qty : 0) *
                            (item.unitPrice >= 0 ? item.unitPrice : 0) *
                            100
                        ) / 100;
                      return (
                        <div
                          key={item.id}
                          className="rounded-md border border-[#2A2A32] bg-[#111115] p-3 space-y-2.5"
                        >
                          <div>
                            <label
                              htmlFor={`item-desc-${item.id}`}
                              className="block text-[11px] text-[#9494A1] mb-1"
                            >
                              Description
                            </label>
                            <input
                              id={`item-desc-${item.id}`}
                              type="text"
                              value={item.description}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it) =>
                                    it.id === item.id
                                      ? { ...it, description: e.target.value }
                                      : it
                                  ),
                                }))
                              }
                              placeholder="Service or product description"
                              className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
                            />
                          </div>

                          <div className="grid grid-cols-12 gap-2 items-end">
                            <div className="col-span-4 sm:col-span-3">
                              <label
                                htmlFor={`item-qty-${item.id}`}
                                className="block text-[11px] text-[#9494A1] mb-1"
                              >
                                Qty
                              </label>
                              <input
                                id={`item-qty-${item.id}`}
                                type="number"
                                min={0.01}
                                step="any"
                                value={item.qty}
                                onChange={(e) => {
                                  const nextQty = Number(e.target.value);
                                  setDraft((prev) => ({
                                    ...prev,
                                    items: prev.items.map((it) => {
                                      if (it.id !== item.id) return it;
                                      const safeQty =
                                        Number.isFinite(nextQty) && nextQty > 0
                                          ? nextQty
                                          : 0;
                                      return {
                                        ...it,
                                        qty: safeQty,
                                        amount:
                                          Math.round(
                                            safeQty * it.unitPrice * 100
                                          ) / 100,
                                      };
                                    }),
                                  }));
                                }}
                                className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F6] text-right"
                              />
                            </div>

                            <div className="col-span-8 sm:col-span-5">
                              <label
                                htmlFor={`item-price-${item.id}`}
                                className="block text-[11px] text-[#9494A1] mb-1"
                              >
                                Unit Price
                              </label>
                              <input
                                id={`item-price-${item.id}`}
                                type="number"
                                min={0}
                                step="any"
                                value={item.unitPrice}
                                onChange={(e) => {
                                  const nextPrice = Number(e.target.value);
                                  setDraft((prev) => ({
                                    ...prev,
                                    items: prev.items.map((it) => {
                                      if (it.id !== item.id) return it;
                                      const safePrice =
                                        Number.isFinite(nextPrice) &&
                                        nextPrice >= 0
                                          ? nextPrice
                                          : 0;
                                      return {
                                        ...it,
                                        unitPrice: safePrice,
                                        amount:
                                          Math.round(it.qty * safePrice * 100) /
                                          100,
                                      };
                                    }),
                                  }));
                                }}
                                className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F6] text-right"
                              />
                            </div>

                            <div className="col-span-12 sm:col-span-4 rounded-md border border-[#2A2A32] bg-[#09090B] px-2.5 py-1.5 min-h-10 flex items-center justify-between sm:block sm:text-right">
                              <span className="block text-[10px] text-[#9494A1]">
                                Line Total
                              </span>
                              <span className="font-mono text-xs font-medium text-[#F4F4F6]">
                                {formatCurrency(
                                  lineTotal,
                                  settings.currencyFormat
                                )}
                              </span>
                            </div>
                          </div>

                          <textarea
                            rows={2}
                            aria-label={`Item ${idx + 1} details`}
                            value={item.details}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                items: prev.items.map((it) =>
                                  it.id === item.id
                                    ? { ...it, details: e.target.value }
                                    : it
                                ),
                              }))
                            }
                            placeholder="Optional specs or billing period notes"
                            className="w-full rounded-md border border-[#2A2A32] bg-[#18181E] px-2.5 py-1.5 text-xs text-[#BDBDC7] placeholder:text-[#9494A1]"
                          />

                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveItem(idx, -1)}
                              aria-label={`Move item ${idx + 1} up`}
                              className="inline-flex items-center justify-center min-w-8 min-h-8 rounded border border-[#2A2A32] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6] disabled:opacity-40"
                            >
                              <ChevronUpIcon className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draft.items.length - 1}
                              onClick={() => moveItem(idx, 1)}
                              aria-label={`Move item ${idx + 1} down`}
                              className="inline-flex items-center justify-center min-w-8 min-h-8 rounded border border-[#2A2A32] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6] disabled:opacity-40"
                            >
                              <ChevronDownIcon className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={draft.items.length <= 1}
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  items: prev.items.filter(
                                    (it) => it.id !== item.id
                                  ),
                                }))
                              }
                              aria-label={`Remove item ${idx + 1}`}
                              className="inline-flex items-center justify-center min-w-8 min-h-8 rounded border border-[#2A2A32] bg-[#18181E] text-[#FCA5A5] hover:border-[#EF4444] disabled:opacity-40"
                            >
                              <TrashIcon className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        items: [
                          ...prev.items,
                          {
                            id: crypto.randomUUID(),
                            description: "",
                            details: "",
                            qty: 1,
                            unitPrice: 0,
                            amount: 0,
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                {/* Section 4: Transactions */}
                <div className="rounded-md border border-[#2A2A32] bg-[#09090B] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#F4F4F6]">
                      Transactions
                    </h3>
                    {draft.id &&
                      computedDraft.balance > 0 &&
                      !draft.manualCancelled && (
                        <button
                          type="button"
                          onClick={() => setMarkPaidTarget(previewInvoice)}
                          className="inline-flex items-center gap-1 min-h-8 rounded border border-[#22C55E] bg-[#0B2416] px-2.5 text-[11px] font-medium text-[#86EFAC] hover:bg-[#103420]"
                        >
                          <CheckIcon className="w-3 h-3" />
                          <span>Mark as Paid</span>
                        </button>
                      )}
                  </div>

                  {draft.transactions.length > 0 && (
                    <div className="space-y-2.5">
                      {draft.transactions.map((tx, idx) => {
                        const gatewayOptions = Array.from(
                          new Set([
                            ...(settings.paymentAccounts ?? []).map(
                              (a) => a.label
                            ),
                            ...PAYMENT_GATEWAY_PRESETS,
                          ])
                        );
                        const isKnownGateway =
                          tx.gateway === "" ||
                          gatewayOptions.includes(tx.gateway);
                        const selectVal = isKnownGateway
                          ? tx.gateway
                          : CUSTOM_GATEWAY_VALUE;

                        return (
                          <div
                            key={tx.id}
                            className="rounded-md border border-[#2A2A32] bg-[#111115] p-2.5 space-y-2"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <input
                                type="date"
                                aria-label={`Transaction ${idx + 1} date`}
                                value={tx.date}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    transactions: prev.transactions.map((row) =>
                                      row.id === tx.id
                                        ? { ...row, date: e.target.value }
                                        : row
                                    ),
                                  }))
                                }
                                className="sm:col-span-3 min-h-9 rounded border border-[#636370] bg-[#18181E] px-2 py-1 text-[11px] text-[#F4F4F6]"
                              />
                              <select
                                aria-label={`Transaction ${idx + 1} gateway`}
                                value={selectVal}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === CUSTOM_GATEWAY_VALUE) {
                                    setDraft((prev) => ({
                                      ...prev,
                                      transactions: prev.transactions.map(
                                        (row) =>
                                          row.id === tx.id
                                            ? {
                                                ...row,
                                                gateway: isKnownGateway
                                                  ? "Custom"
                                                  : row.gateway,
                                              }
                                            : row
                                      ),
                                    }));
                                  } else {
                                    const matchedAcc = (
                                      settings.paymentAccounts ?? []
                                    ).find((a) => a.label === val);
                                    setDraft((prev) => ({
                                      ...prev,
                                      transactions: prev.transactions.map(
                                        (row) =>
                                          row.id === tx.id
                                            ? {
                                                ...row,
                                                gateway: val,
                                                destination: matchedAcc
                                                  ? formatPaymentAccountDestination(
                                                      matchedAcc
                                                    )
                                                  : row.destination,
                                              }
                                            : row
                                      ),
                                    }));
                                  }
                                }}
                                className="sm:col-span-3 min-h-9 rounded border border-[#636370] bg-[#18181E] px-2 py-1 text-[11px] text-[#F4F4F6]"
                              >
                                <option value="">
                                  Select payment method...
                                </option>
                                {gatewayOptions.map((g) => (
                                  <option key={g} value={g}>
                                    {g}
                                  </option>
                                ))}
                                <option value={CUSTOM_GATEWAY_VALUE}>
                                  Custom...
                                </option>
                              </select>
                              <input
                                type="text"
                                aria-label={`Transaction ${idx + 1} ID`}
                                value={tx.transactionId}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    transactions: prev.transactions.map((row) =>
                                      row.id === tx.id
                                        ? {
                                            ...row,
                                            transactionId: e.target.value,
                                          }
                                        : row
                                    ),
                                  }))
                                }
                                placeholder="Transaction ID"
                                className="sm:col-span-3 min-h-9 rounded border border-[#636370] bg-[#18181E] px-2 py-1 font-mono text-[11px] text-[#F4F4F6]"
                              />
                              <div className="sm:col-span-3 flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  aria-label={`Transaction ${idx + 1} amount`}
                                  value={tx.amount}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      transactions: prev.transactions.map(
                                        (row) =>
                                          row.id === tx.id
                                            ? {
                                                ...row,
                                                amount:
                                                  Number(e.target.value) || 0,
                                              }
                                            : row
                                      ),
                                    }))
                                  }
                                  className="w-full min-h-9 rounded border border-[#636370] bg-[#18181E] px-2 py-1 font-mono text-[11px] text-[#F4F4F6] text-right"
                                />
                                <button
                                  type="button"
                                  aria-label={`Remove transaction ${idx + 1}`}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      transactions: prev.transactions.filter(
                                        (row) => row.id !== tx.id
                                      ),
                                    }))
                                  }
                                  className="inline-flex items-center justify-center min-w-9 min-h-9 rounded border border-[#2A2A32] bg-[#18181E] text-[#FCA5A5] hover:border-[#EF4444]"
                                >
                                  <TrashIcon className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              {!isKnownGateway && (
                                <input
                                  type="text"
                                  aria-label={`Transaction ${idx + 1} custom gateway`}
                                  value={tx.gateway}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      transactions: prev.transactions.map(
                                        (row) =>
                                          row.id === tx.id
                                            ? {
                                                ...row,
                                                gateway: e.target.value,
                                              }
                                            : row
                                      ),
                                    }))
                                  }
                                  placeholder="Enter custom payment method"
                                  className="sm:col-span-5 min-h-8 rounded border border-[#636370] bg-[#18181E] px-2 py-1 text-[11px] text-[#F4F4F6]"
                                />
                              )}
                              <input
                                type="text"
                                aria-label={`Transaction ${idx + 1} destination account`}
                                value={tx.destination ?? ""}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    transactions: prev.transactions.map((row) =>
                                      row.id === tx.id
                                        ? {
                                            ...row,
                                            destination: e.target.value,
                                          }
                                        : row
                                    ),
                                  }))
                                }
                                placeholder="Destination account (optional, e.g. BCA 1234567890 a/n Name)"
                                className={`${
                                  !isKnownGateway
                                    ? "sm:col-span-7"
                                    : "sm:col-span-12"
                                } min-h-8 rounded border border-[#2A2A32] bg-[#18181E] px-2 py-1 text-[11px] text-[#BDBDC7] placeholder:text-[#71717A]`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const selectedAcc =
                        (settings.paymentAccounts ?? []).find(
                          (a) => a.id === draft.paymentAccountId
                        ) ?? null;
                      setDraft((prev) => ({
                        ...prev,
                        transactions: [
                          ...prev.transactions,
                          {
                            id: crypto.randomUUID(),
                            date: getTodayDateInput(),
                            gateway: selectedAcc ? selectedAcc.label : "",
                            destination: selectedAcc
                              ? formatPaymentAccountDestination(selectedAcc)
                              : "",
                            transactionId: "",
                            amount: computedDraft.balance,
                          },
                        ],
                      }));
                    }}
                    className="inline-flex items-center gap-1.5 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#2A2A32]"
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                    <span>Record Payment</span>
                  </button>
                </div>

                {/* Section 5: Totals Summary */}
                <div className="rounded-md border border-[#2A2A32] bg-[#09090B] p-3.5 space-y-2.5">
                  <h3 className="text-xs font-semibold text-[#F4F4F6]">
                    Totals Summary
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <p className="text-[11px] text-[#9494A1]">Sub Total</p>
                      <p className="font-mono text-xs font-medium text-[#F4F4F6] mt-1">
                        {formatCurrency(
                          computedDraft.subTotal,
                          settings.currencyFormat
                        )}
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="inv-credit"
                        className="block text-[11px] text-[#9494A1]"
                      >
                        Credit
                      </label>
                      <input
                        id="inv-credit"
                        type="number"
                        min={0}
                        step="any"
                        value={draft.credit}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            credit: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="mt-1 w-full min-h-9 rounded border border-[#636370] bg-[#18181E] px-2 py-1 font-mono text-xs text-[#F4F4F6]"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] text-[#9494A1]">Total</p>
                      <p className="font-mono text-xs font-semibold text-[#F4F4F6] mt-1">
                        {formatCurrency(
                          computedDraft.total,
                          settings.currencyFormat
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#9494A1]">Balance</p>
                      <p
                        className={`font-mono text-xs font-semibold mt-1 ${
                          computedDraft.balance <= 0
                            ? "text-[#86EFAC]"
                            : "text-[#FCA5A5]"
                        }`}
                      >
                        {formatCurrency(
                          computedDraft.balance,
                          settings.currencyFormat
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Right Panel: Live A4 Invoice Preview */}
            <section
              aria-label="Live Invoice Preview"
              className={`print-preview-shell lg:col-span-7 rounded-lg border border-[#2A2A32] bg-[#111115] overflow-hidden print:block! print:border-none print:bg-white ${
                mobilePane === "edit" ? "hidden lg:block" : "block"
              }`}
            >
              <div className="no-print border-b border-[#2A2A32] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#F4F4F6]">
                  Live Invoice Preview
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(70, z - 10))}
                    aria-label="Zoom out preview"
                    className="min-w-9 min-h-9 rounded border border-[#636370] bg-[#18181E] text-xs text-[#F4F4F6] hover:bg-[#2A2A32]"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(100)}
                    className="min-h-9 rounded border border-[#2A2A32] bg-[#09090B] px-2.5 font-mono text-xs text-[#BDBDC7]"
                  >
                    {zoom}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(125, z + 10))}
                    aria-label="Zoom in preview"
                    className="min-w-9 min-h-9 rounded border border-[#636370] bg-[#18181E] text-xs text-[#F4F4F6] hover:bg-[#2A2A32]"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="print-preview-shell p-4 sm:p-6 bg-[#09090B] overflow-auto print:p-0 print:bg-white print:overflow-visible">
                <InvoicePaperPreview
                  invoice={previewInvoice}
                  settings={settings}
                  zoom={zoom}
                />
              </div>
            </section>
          </div>
        </div>
      )}

      <MarkPaidModal
        invoice={markPaidTarget}
        currencyFormat={settings.currencyFormat}
        paymentAccounts={settings.paymentAccounts ?? []}
        onClose={() => setMarkPaidTarget(null)}
        onPaid={(updated) => {
          setInvoices((prev) =>
            prev.map((inv) => (inv.id === updated.id ? updated : inv))
          );
          if (draft.id === updated.id) {
            setDraft(draftFromInvoice(updated));
          }
          onNotify(`Invoice #${updated.number} marked as ${updated.status}.`);
        }}
      />

      <InvoiceSettingsModal
        open={settingsOpen}
        settings={settings}
        clients={clients}
        onClose={() => setSettingsOpen(false)}
        onSettingsSaved={(nextSettings, nextNum) => {
          setSettings(nextSettings);
          setNextInvoiceNumber(nextNum);
        }}
        onClientsChanged={setClients}
        onNotify={onNotify}
      />

      <dialog
        ref={deleteDialogRef}
        onClose={() => setDeleteTarget(null)}
        onClick={(e) => {
          if (e.target === deleteDialogRef.current) setDeleteTarget(null);
        }}
        aria-labelledby="delete-invoice-title"
        className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
      >
        {deleteTarget && (
          <div className="p-5 sm:p-6 space-y-4">
            <h2
              id="delete-invoice-title"
              className="text-base font-semibold text-[#F4F4F6]"
            >
              Delete Invoice #{deleteTarget.number}?
            </h2>
            <p className="text-sm text-[#BDBDC7] leading-relaxed">
              This invoice for{" "}
              <strong className="text-[#F4F4F6]">
                {deleteTarget.clientName}
              </strong>{" "}
              will be permanently removed from Upstash Redis.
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
                onClick={confirmDelete}
                className="min-h-11 rounded-md border border-[#EF4444] bg-[#2A0E11] px-4 py-2 text-sm font-semibold text-[#FCA5A5] hover:bg-[#3B1217] disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </main>
  );
}
