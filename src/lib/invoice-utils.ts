import type {
  CurrencyFormat,
  InvoiceLineItem,
  InvoiceSettings,
  InvoiceStatus,
  InvoiceTransaction,
} from "./types";

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  issuerName: "Archie Solutions",
  issuerSubtitle: "archiesolutions.id",
  logoDataUrl: "",
  currencyFormat: "WHMCS_IDR",
  startingNumber: 100001,
};

export const PAYMENT_GATEWAY_PRESETS = [
  "QRIS (ShopeePay)",
  "Bank Transfer",
  "E-Wallet",
] as const;

export function formatCurrency(
  amount: number,
  format: CurrencyFormat = "WHMCS_IDR"
): string {
  const safe = Number.isFinite(amount) ? amount : 0;

  if (format === "USD") {
    const absFormatted = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(safe));
    return safe < 0 ? `-$${absFormatted}` : `$${absFormatted}`;
  }

  const rounded = Math.round(safe);
  const abs = Math.abs(rounded);

  if (format === "STANDARD_IDR") {
    const formatted = new Intl.NumberFormat("id-ID", {
      maximumFractionDigits: 0,
    }).format(abs);
    return rounded < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
  }

  // WHMCS IDR style: Rp10,000-
  const formatted = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(abs);
  return rounded < 0 ? `-Rp${formatted}-` : `Rp${formatted}-`;
}

function getOrdinalSuffix(day: number): string {
  if (day >= 11 && day <= 13) return "th";
  switch (day % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
}

export function formatWhmcsDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const date = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date(dateStr);

  if (Number.isNaN(date.getTime())) return dateStr;

  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: "UTC",
  }).format(date);
  const month = new Intl.DateTimeFormat("en-US", {
    month: "long",
    timeZone: "UTC",
  }).format(date);
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();

  return `${weekday}, ${month} ${day}${getOrdinalSuffix(day)}, ${year}`;
}

export function getTodayDateInput(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysDateInput(dateStr: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const base = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date();
  base.setUTCDate(base.getUTCDate() + days);
  const year = base.getUTCFullYear();
  const month = String(base.getUTCMonth() + 1).padStart(2, "0");
  const day = String(base.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computeInvoiceTotalsAndStatus(input: {
  items: Pick<InvoiceLineItem, "amount">[];
  credit: number;
  transactions: Pick<InvoiceTransaction, "amount">[];
  manualCancelled: boolean;
}): {
  subTotal: number;
  total: number;
  paidTotal: number;
  balance: number;
  status: InvoiceStatus;
} {
  const subTotal = input.items.reduce(
    (sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0),
    0
  );
  const safeCredit =
    Number.isFinite(input.credit) && input.credit > 0 ? input.credit : 0;
  const total = Math.max(0, subTotal - safeCredit);
  const paidTotal = input.transactions.reduce(
    (sum, tx) => sum + (Number.isFinite(tx.amount) ? tx.amount : 0),
    0
  );
  const balance = Math.max(0, total - paidTotal);

  let status: InvoiceStatus;
  if (input.manualCancelled) {
    status = "CANCELLED";
  } else if (total > 0 && balance <= 0) {
    status = "PAID";
  } else if (paidTotal > 0 && balance > 0) {
    status = "PARTIAL";
  } else if (total === 0 && paidTotal > 0) {
    status = "PAID";
  } else {
    status = "UNPAID";
  }

  return { subTotal, total, paidTotal, balance, status };
}
