import type {
  BankAccountInfo,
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
  paymentAccounts: [],
};

export const PAYMENT_GATEWAY_PRESETS = [
  "BCA (Bank Transfer)",
  "Bank Transfer",
  "QRIS (ShopeePay)",
  "E-Wallet",
  "Cash",
] as const;

export function formatPaymentAccountDestination(
  account: Partial<BankAccountInfo> | null | undefined
): string {
  if (!account) return "";
  const bank = (account.bankName ?? "").trim();
  const num = (account.accountNumber ?? "").trim();
  const holder = (account.accountName ?? "").trim();
  const parts = [bank, num].filter(Boolean);
  if (holder) parts.push(`a/n ${holder}`);
  return parts.join(" ");
}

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

export function formatQty(qty: number): string {
  const safe = Number.isFinite(qty) && qty > 0 ? qty : 1;
  if (Number.isInteger(safe)) return String(safe);
  return String(Number(safe.toFixed(4)));
}

export function normalizeLineItem(
  item: Partial<InvoiceLineItem> & { amount?: number }
): InvoiceLineItem {
  const rawQty = Number(item.qty);
  const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 1;
  const rawAmount = Number(item.amount);
  const fallbackAmount =
    Number.isFinite(rawAmount) && rawAmount >= 0 ? rawAmount : 0;
  const rawUnitPrice =
    item.unitPrice !== undefined && item.unitPrice !== null
      ? Number(item.unitPrice)
      : fallbackAmount / qty;
  const unitPrice =
    Number.isFinite(rawUnitPrice) && rawUnitPrice >= 0 ? rawUnitPrice : 0;
  const amount = Math.round(qty * unitPrice * 100) / 100;

  return {
    id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
    description: typeof item.description === "string" ? item.description : "",
    details: typeof item.details === "string" ? item.details : "",
    qty,
    unitPrice,
    amount,
  };
}

export function computeInvoiceTotalsAndStatus(input: {
  items: Array<
    Pick<InvoiceLineItem, "amount"> &
      Partial<Pick<InvoiceLineItem, "qty" | "unitPrice">>
  >;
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
  const subTotal = input.items.reduce((sum, item) => {
    if (
      typeof item.qty === "number" &&
      Number.isFinite(item.qty) &&
      item.qty > 0 &&
      typeof item.unitPrice === "number" &&
      Number.isFinite(item.unitPrice) &&
      item.unitPrice >= 0
    ) {
      return sum + Math.round(item.qty * item.unitPrice * 100) / 100;
    }
    return sum + (Number.isFinite(item.amount) ? item.amount : 0);
  }, 0);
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
