"use client";

import {
  formatCurrency,
  formatQty,
  formatWhmcsDate,
  getTodayDateInput,
  normalizeLineItem,
} from "@/lib/invoice-utils";
import type { InvoiceItem, InvoiceSettings, InvoiceStatus } from "@/lib/types";
import { ArchieLogo } from "./ArchieLogo";

interface InvoicePaperPreviewProps {
  invoice: InvoiceItem;
  settings: InvoiceSettings;
  zoom?: number;
}

function getRibbonStyle(status: InvoiceStatus): string {
  switch (status) {
    case "PAID":
      return "bg-[#22C55E] text-white";
    case "PARTIAL":
      return "bg-[#D97706] text-white";
    case "CANCELLED":
      return "bg-[#64748B] text-white";
    case "UNPAID":
    default:
      return "bg-[#DC2626] text-white";
  }
}

export function InvoicePaperPreview({
  invoice,
  settings,
  zoom = 100,
}: InvoicePaperPreviewProps) {
  const words = settings.issuerName.trim().toUpperCase().split(/\s+/);
  const firstWord = words[0] || "ARCHIE";
  const restWords = words.slice(1).join(" ");
  const generatedDate = formatWhmcsDate(getTodayDateInput());

  return (
    <div
      className="invoice-print-sheet relative mx-auto bg-white text-[#18181B] border border-[#D4D4D8] shadow-xl overflow-hidden select-text"
      style={{
        width: "100%",
        maxWidth: "794px",
        minHeight: "1040px",
        transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
        transformOrigin: "top center",
      }}
    >
      {/* Diagonal Corner Status Ribbon */}
      {invoice.showStatusRibbon !== false && (
        <div
          className="invoice-print-exact pointer-events-none absolute top-0 right-0 w-36 h-36 overflow-hidden"
          aria-label={`Invoice status: ${invoice.status}`}
        >
          <div
            className={`invoice-print-exact absolute top-[26px] -right-[38px] w-44 py-1.5 text-center text-xs font-bold tracking-wider uppercase rotate-45 shadow-sm ${getRibbonStyle(
              invoice.status
            )}`}
          >
            {invoice.status}
          </div>
        </div>
      )}

      <div className="p-8 sm:p-11 flex flex-col min-h-[1040px]">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-[#E4E4E7]">
          <div className="invoice-print-exact flex items-center gap-3.5">
            <ArchieLogo
              variant="paper"
              size={46}
              logoDataUrl={settings.logoDataUrl}
            />
            <div className="flex flex-col justify-center">
              <div className="text-[16px] font-bold tracking-tight text-[#18181B] leading-[1.08]">
                <div className="flex items-center gap-1.5">
                  <span>{firstWord}</span>
                  <span
                    aria-hidden="true"
                    className="font-bold text-[#F2AC34]"
                  >
                    /
                  </span>
                </div>
                {restWords && <div>{restWords}</div>}
              </div>
              {settings.issuerSubtitle && (
                <p className="text-[11px] text-[#71717A] leading-tight mt-1">
                  {settings.issuerSubtitle}
                </p>
              )}
            </div>
          </div>

          <div
            className={`sm:text-right ${
              invoice.showStatusRibbon !== false ? "sm:pr-12" : ""
            }`}
          >
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#18181B]">
              INVOICE #{invoice.number}
            </h2>
            <p className="text-xs text-[#52525B] mt-1.5">
              Invoice Date: {formatWhmcsDate(invoice.invoiceDate)}
            </p>
            <p className="text-xs text-[#52525B] mt-0.5">
              Due Date: {formatWhmcsDate(invoice.dueDate)}
            </p>
          </div>
        </div>

        {/* Invoiced To */}
        <div className="mt-6 mb-7">
          <p className="text-xs font-semibold text-[#52525B]">Invoiced To:</p>
          <p className="text-sm font-bold text-[#18181B] mt-1">
            {invoice.clientName || "Client Name"}
          </p>
          {invoice.clientAddress ? (
            <p className="text-xs text-[#52525B] whitespace-pre-line leading-relaxed mt-0.5 max-w-md">
              {invoice.clientAddress}
            </p>
          ) : (
            <p className="text-xs text-[#A1A1AA] italic mt-0.5">
              No address specified
            </p>
          )}
        </div>

        {/* Line Items Table */}
        <div className="border border-[#D4D4D8] rounded-sm overflow-hidden">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="invoice-print-exact bg-[#F4F4F5] border-b border-[#D4D4D8]">
                <th className="px-3.5 py-2.5 text-xs font-semibold text-[#18181B]">
                  Description
                </th>
                <th className="px-2.5 py-2.5 text-xs font-semibold text-[#18181B] text-right w-16">
                  Qty
                </th>
                <th className="px-3 py-2.5 text-xs font-semibold text-[#18181B] text-right w-28">
                  Unit Price
                </th>
                <th className="px-3.5 py-2.5 text-xs font-semibold text-[#18181B] text-right w-32">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((rawItem) => {
                const item = normalizeLineItem(rawItem);
                return (
                  <tr
                    key={item.id}
                    className="border-b border-[#E4E4E7] align-top"
                  >
                    <td className="px-3.5 py-3">
                      <div className="text-xs font-semibold text-[#18181B]">
                        {item.description || "Untitled item"}
                      </div>
                      {item.details && (
                        <div className="text-[11px] text-[#52525B] whitespace-pre-line leading-relaxed mt-1">
                          {item.details}
                        </div>
                      )}
                    </td>
                    <td className="px-2.5 py-3 text-xs text-[#18181B] text-right whitespace-nowrap tabular-nums">
                      {formatQty(item.qty)}
                    </td>
                    <td className="px-3 py-3 text-xs text-[#52525B] text-right whitespace-nowrap tabular-nums">
                      {formatCurrency(item.unitPrice, settings.currencyFormat)}
                    </td>
                    <td className="px-3.5 py-3 text-xs font-medium text-[#18181B] text-right whitespace-nowrap tabular-nums">
                      {formatCurrency(item.amount, settings.currencyFormat)}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-b border-[#E4E4E7]">
                <td
                  colSpan={3}
                  className="px-3.5 py-2 text-xs text-[#52525B] text-right"
                >
                  Sub Total:
                </td>
                <td className="px-3.5 py-2 text-xs font-medium text-[#18181B] text-right whitespace-nowrap tabular-nums">
                  {formatCurrency(invoice.subTotal, settings.currencyFormat)}
                </td>
              </tr>
              <tr className="border-b border-[#E4E4E7]">
                <td
                  colSpan={3}
                  className="px-3.5 py-2 text-xs text-[#52525B] text-right"
                >
                  Credit:
                </td>
                <td className="px-3.5 py-2 text-xs font-medium text-[#18181B] text-right whitespace-nowrap tabular-nums">
                  {formatCurrency(invoice.credit, settings.currencyFormat)}
                </td>
              </tr>
              <tr className="invoice-print-exact bg-[#F4F4F5]">
                <td
                  colSpan={3}
                  className="px-3.5 py-2.5 text-xs font-bold text-[#18181B] text-right"
                >
                  Total:
                </td>
                <td className="px-3.5 py-2.5 text-xs font-bold text-[#18181B] text-right whitespace-nowrap tabular-nums">
                  {formatCurrency(invoice.total, settings.currencyFormat)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Transactions Section */}
        <div className="mt-7 mb-8">
          <h3 className="text-sm font-bold text-[#18181B] mb-2.5">
            Transactions
          </h3>
          <div className="border border-[#D4D4D8] rounded-sm overflow-hidden">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="invoice-print-exact bg-[#F4F4F5] border-b border-[#D4D4D8]">
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#18181B]">
                    Transaction Date
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#18181B]">
                    Gateway
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#18181B]">
                    Transaction ID
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#18181B] text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoice.transactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3 py-4 text-center text-xs text-[#52525B]"
                    >
                      No Related Transactions Found
                    </td>
                  </tr>
                ) : (
                  invoice.transactions.map((tx) => (
                    <tr
                      key={tx.id}
                      className="border-t border-[#E4E4E7] first:border-t-0"
                    >
                      <td className="px-3 py-2.5 text-[11px] text-[#18181B]">
                        {formatWhmcsDate(tx.date)}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-[#18181B]">
                        {tx.gateway}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-[#18181B] font-mono">
                        {tx.transactionId || "-"}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] font-medium text-[#18181B] text-right whitespace-nowrap">
                        {formatCurrency(tx.amount, settings.currencyFormat)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-auto pt-10 text-center text-[11px] text-[#71717A] space-y-1">
          <p>PDF Generated on {generatedDate}</p>
          {settings.issuerSubtitle && <p>{settings.issuerSubtitle}</p>}
        </div>
      </div>
    </div>
  );
}
