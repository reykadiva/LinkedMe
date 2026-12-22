import {
  CURRENCY_FORMATS,
  LINK_CATEGORIES,
  SNIPPET_CATEGORIES,
  type BankAccountInfo,
  type CurrencyFormat,
  type InvoiceLineItem,
  type InvoiceSettings,
  type InvoiceTransaction,
  type LinkCategory,
  type LinkItem,
  type PaymentAccount,
  type SnippetCategory,
  type ValidatedLinkInput,
  type ValidatedSnippetInput,
} from "./types";

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-_]{0,62}[a-z0-9])?$/;
const RESERVED_SLUGS = new Set(["api", "login", "logout", "_next", "static"]);

export function sanitizeSlugInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
}

export function validateSlug(
  raw: unknown
): { ok: true; slug: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Slug must be a string." };
  }
  const slug = raw.trim().toLowerCase();
  if (!slug) {
    return { ok: false, error: "Short slug is required." };
  }
  if (slug.length > 64) {
    return { ok: false, error: "Slug must be 64 characters or fewer." };
  }
  if (!SLUG_PATTERN.test(slug)) {
    return {
      ok: false,
      error:
        "Slug may only contain lowercase letters, numbers, hyphens (-), or underscores (_), and must start and end with a letter or number.",
    };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { ok: false, error: `Slug "${slug}" is reserved by the system.` };
  }
  return { ok: true, slug };
}

export function validateHttpUrl(
  raw: unknown
): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, error: "Destination URL is required." };
  }
  const trimmed = raw.trim();
  if (trimmed.length > 2048) {
    return {
      ok: false,
      error: "Destination URL is too long (maximum 2048 characters).",
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        ok: false,
        error: "URL must start with http:// or https://.",
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: "Invalid destination URL format." };
  }
}

// Block loopback, link-local, RFC1918, and cloud metadata targets during server-side ping checks.
export function isSafePingTarget(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "Invalid URL." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "URL protocol is not supported for ping." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "0:0:0:0:0:0:0:1" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  ) {
    return {
      ok: false,
      error: "Local or internal hosts are blocked from server-side ping.",
    };
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    const isPrivate =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127);

    if (isPrivate) {
      return {
        ok: false,
        error: "Private IP addresses or cloud metadata endpoints are blocked.",
      };
    }
  }

  return { ok: true, url: parsed };
}

export function isValidCategory(value: unknown): value is LinkCategory {
  return (
    typeof value === "string" &&
    (LINK_CATEGORIES as readonly string[]).includes(value)
  );
}

// Map legacy stored category values (e.g. "Lainnya") to "Other" for backward compatibility.
export function normalizeCategory(value: unknown): LinkCategory {
  if (isValidCategory(value)) return value;
  return "Other";
}

export function normalizeTags(raw: unknown): string[] {
  const source: string[] = Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === "string")
    : typeof raw === "string"
      ? raw.split(",")
      : [];

  const seen = new Set<string>();
  const clean: string[] = [];

  for (const entry of source) {
    const tag = entry.trim().replace(/^#+/, "").slice(0, 28);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(tag);
    if (clean.length >= 12) break;
  }

  return clean;
}

export function validateLinkInput(
  payload: unknown
): { ok: true; data: ValidatedLinkInput } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid link payload." };
  }

  const record = payload as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.trim() : "";
  if (!title) {
    return { ok: false, error: "Link title is required." };
  }
  if (title.length > 120) {
    return { ok: false, error: "Link title must be 120 characters or fewer." };
  }

  const urlCheck = validateHttpUrl(record.url);
  if (!urlCheck.ok) return urlCheck;

  const slugCheck = validateSlug(record.slug);
  if (!slugCheck.ok) return slugCheck;

  const category = normalizeCategory(record.category);

  const note =
    typeof record.note === "string" ? record.note.trim().slice(0, 500) : "";
  const pinned = Boolean(record.pinned);
  const tags = normalizeTags(record.tags);

  return {
    ok: true,
    data: {
      title,
      url: urlCheck.url,
      slug: slugCheck.slug,
      category,
      tags,
      note,
      pinned,
    },
  };
}

export const SNIPPET_TITLE_MAX = 120;
export const SNIPPET_CONTENT_MAX = 5000;

export function isValidSnippetCategory(
  value: unknown
): value is SnippetCategory {
  return (
    typeof value === "string" &&
    (SNIPPET_CATEGORIES as readonly string[]).includes(value)
  );
}

export function normalizeSnippetCategory(value: unknown): SnippetCategory {
  if (isValidSnippetCategory(value)) return value;
  return "General";
}

// Bulk Add separator: a line holding three or more hyphens splits the pasted text into separate snippets.
const BULK_SEPARATOR_PATTERN = /^-{3,}$/;

export function splitSnippetBlocks(raw: string): string[] {
  if (!raw.trim()) return [];

  const blocks: string[][] = [[]];
  for (const line of raw.split(/\r?\n/)) {
    if (BULK_SEPARATOR_PATTERN.test(line.trim())) {
      blocks.push([]);
      continue;
    }
    blocks[blocks.length - 1].push(line);
  }

  return blocks
    .map((block) => block.join("\n").trim())
    .filter((block) => block.length > 0);
}

export function deriveSnippetTitle(content: string): string {
  const firstLine = content.split(/\r?\n/).find((line) => line.trim().length > 0);
  const cleaned = (firstLine ?? "")
    .replace(/^[#>*\-\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "Untitled snippet";
  if (cleaned.length <= SNIPPET_TITLE_MAX) return cleaned;
  return `${cleaned.slice(0, SNIPPET_TITLE_MAX - 3).trimEnd()}...`;
}

export function validateSnippetInput(
  payload: unknown
): { ok: true; data: ValidatedSnippetInput } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid snippet payload." };
  }

  const record = payload as Record<string, unknown>;
  const content =
    typeof record.content === "string" ? record.content.trim() : "";
  if (!content) {
    return { ok: false, error: "Promo snippet text is required." };
  }
  if (content.length > SNIPPET_CONTENT_MAX) {
    return {
      ok: false,
      error: `Snippet text must be ${SNIPPET_CONTENT_MAX} characters or fewer.`,
    };
  }

  const rawTitle = typeof record.title === "string" ? record.title.trim() : "";
  const title = (rawTitle || deriveSnippetTitle(content)).slice(
    0,
    SNIPPET_TITLE_MAX
  );

  return {
    ok: true,
    data: {
      title,
      content,
      category: normalizeSnippetCategory(record.category),
    },
  };
}

export function coerceImportedLink(
  raw: unknown
): { ok: true; item: LinkItem } | { ok: false; error: string } {
  const baseCheck = validateLinkInput(raw);
  if (!baseCheck.ok) return baseCheck;

  const record = raw as Record<string, unknown>;
  const now = new Date().toISOString();
  const id =
    typeof record.id === "string" && record.id.trim().length >= 6
      ? record.id.trim().slice(0, 64)
      : crypto.randomUUID();

  const clicks =
    typeof record.clicks === "number" &&
    Number.isFinite(record.clicks) &&
    record.clicks >= 0
      ? Math.floor(record.clicks)
      : 0;

  const lastAccessedAt =
    typeof record.lastAccessedAt === "string" &&
    !Number.isNaN(Date.parse(record.lastAccessedAt))
      ? new Date(record.lastAccessedAt).toISOString()
      : null;

  const createdAt =
    typeof record.createdAt === "string" &&
    !Number.isNaN(Date.parse(record.createdAt))
      ? new Date(record.createdAt).toISOString()
      : now;

  const updatedAt =
    typeof record.updatedAt === "string" &&
    !Number.isNaN(Date.parse(record.updatedAt))
      ? new Date(record.updatedAt).toISOString()
      : now;

  let lastCheck: LinkItem["lastCheck"] = null;
  if (record.lastCheck && typeof record.lastCheck === "object") {
    const lc = record.lastCheck as Record<string, unknown>;
    const state = lc.state;
    if (
      state === "online" ||
      state === "slow" ||
      state === "down" ||
      state === "unchecked"
    ) {
      lastCheck = {
        state,
        statusCode: typeof lc.statusCode === "number" ? lc.statusCode : null,
        latencyMs: typeof lc.latencyMs === "number" ? lc.latencyMs : null,
        checkedAt:
          typeof lc.checkedAt === "string" &&
          !Number.isNaN(Date.parse(lc.checkedAt))
            ? new Date(lc.checkedAt).toISOString()
            : now,
        error: typeof lc.error === "string" ? lc.error.slice(0, 180) : undefined,
      };
    }
  }

  return {
    ok: true,
    item: {
      id,
      ...baseCheck.data,
      clicks,
      lastAccessedAt,
      lastCheck,
      createdAt,
      updatedAt,
    },
  };
}

const DATE_YYYY_MM_DD = /^\d{4}-\d{2}-\d{2}$/;

export interface ValidatedInvoiceInput {
  number?: string;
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

export function validateInvoiceInput(
  payload: unknown
): { ok: true; data: ValidatedInvoiceInput } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid invoice payload." };
  }

  const record = payload as Record<string, unknown>;

  let number: string | undefined;
  if (typeof record.number === "string" && record.number.trim().length > 0) {
    const cleanNum = record.number.trim().replace(/^#/, "").slice(0, 32);
    if (!/^[a-zA-Z0-9-_]+$/.test(cleanNum)) {
      return {
        ok: false,
        error: "Invoice number may only contain letters, digits, hyphens, or underscores.",
      };
    }
    number = cleanNum;
  }

  const invoiceDate =
    typeof record.invoiceDate === "string" ? record.invoiceDate.trim() : "";
  if (!DATE_YYYY_MM_DD.test(invoiceDate)) {
    return { ok: false, error: "Invoice date must be in YYYY-MM-DD format." };
  }

  const dueDate =
    typeof record.dueDate === "string" ? record.dueDate.trim() : "";
  if (!DATE_YYYY_MM_DD.test(dueDate)) {
    return { ok: false, error: "Due date must be in YYYY-MM-DD format." };
  }

  const clientName =
    typeof record.clientName === "string" ? record.clientName.trim() : "";
  if (!clientName) {
    return { ok: false, error: "Client name is required." };
  }
  if (clientName.length > 160) {
    return {
      ok: false,
      error: "Client name must be 160 characters or fewer.",
    };
  }

  const clientAddress =
    typeof record.clientAddress === "string"
      ? record.clientAddress.trim().slice(0, 600)
      : "";

  const clientId =
    typeof record.clientId === "string" && record.clientId.trim().length > 0
      ? record.clientId.trim().slice(0, 64)
      : null;

  if (!Array.isArray(record.items) || record.items.length === 0) {
    return { ok: false, error: "At least one line item is required." };
  }

  const items: InvoiceLineItem[] = [];
  for (const rawItem of record.items.slice(0, 100)) {
    if (!rawItem || typeof rawItem !== "object") continue;
    const obj = rawItem as Record<string, unknown>;
    const description =
      typeof obj.description === "string" ? obj.description.trim() : "";
    if (!description) {
      return { ok: false, error: "Each line item must have a description." };
    }
    const details =
      typeof obj.details === "string" ? obj.details.trim().slice(0, 1000) : "";

    const qty = obj.qty !== undefined && obj.qty !== null ? Number(obj.qty) : 1;
    if (!Number.isFinite(qty) || qty <= 0) {
      return {
        ok: false,
        error: "Line item quantity must be greater than zero.",
      };
    }

    const fallbackAmount =
      obj.amount !== undefined && obj.amount !== null ? Number(obj.amount) : NaN;
    const unitPrice =
      obj.unitPrice !== undefined && obj.unitPrice !== null
        ? Number(obj.unitPrice)
        : Number.isFinite(fallbackAmount)
          ? fallbackAmount / qty
          : NaN;

    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return {
        ok: false,
        error: "Line item unit price must be a valid non-negative number.",
      };
    }

    const amount = Math.round(qty * unitPrice * 100) / 100;

    items.push({
      id:
        typeof obj.id === "string" && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : crypto.randomUUID(),
      description: description.slice(0, 240),
      details,
      qty,
      unitPrice,
      amount,
    });
  }

  if (items.length === 0) {
    return { ok: false, error: "At least one valid line item is required." };
  }

  const credit = Number(record.credit ?? 0);
  if (!Number.isFinite(credit) || credit < 0) {
    return { ok: false, error: "Credit must be a non-negative number." };
  }

  const transactions: InvoiceTransaction[] = [];
  if (Array.isArray(record.transactions)) {
    for (const rawTx of record.transactions.slice(0, 100)) {
      if (!rawTx || typeof rawTx !== "object") continue;
      const obj = rawTx as Record<string, unknown>;
      const date = typeof obj.date === "string" ? obj.date.trim() : "";
      if (!DATE_YYYY_MM_DD.test(date)) {
        return {
          ok: false,
          error: "Each transaction date must be in YYYY-MM-DD format.",
        };
      }
      const gateway =
        typeof obj.gateway === "string" ? obj.gateway.trim().slice(0, 120) : "";
      if (!gateway) {
        return { ok: false, error: "Each transaction requires a payment gateway." };
      }
      const destination =
        typeof obj.destination === "string"
          ? obj.destination.trim().slice(0, 180)
          : "";
      const transactionId =
        typeof obj.transactionId === "string"
          ? obj.transactionId.trim().slice(0, 120)
          : "";
      const amount = Number(obj.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return {
          ok: false,
          error: "Each transaction amount must be greater than zero.",
        };
      }
      transactions.push({
        id:
          typeof obj.id === "string" && obj.id.trim()
            ? obj.id.trim().slice(0, 64)
            : crypto.randomUUID(),
        date,
        gateway,
        destination: destination || undefined,
        transactionId,
        amount,
      });
    }
  }

  const paymentAccountId =
    typeof record.paymentAccountId === "string" &&
    record.paymentAccountId.trim().length > 0
      ? record.paymentAccountId.trim().slice(0, 64)
      : null;

  let bankAccountSnapshot: BankAccountInfo | null = null;
  if (
    record.bankAccountSnapshot &&
    typeof record.bankAccountSnapshot === "object"
  ) {
    const snap = record.bankAccountSnapshot as Record<string, unknown>;
    const bankName =
      typeof snap.bankName === "string" ? snap.bankName.trim().slice(0, 80) : "";
    const accountName =
      typeof snap.accountName === "string"
        ? snap.accountName.trim().slice(0, 120)
        : "";
    const accountNumber =
      typeof snap.accountNumber === "string"
        ? snap.accountNumber.trim().slice(0, 80)
        : "";
    if (bankName || accountName || accountNumber) {
      bankAccountSnapshot = { bankName, accountName, accountNumber };
    }
  }

  return {
    ok: true,
    data: {
      number,
      manualCancelled: Boolean(record.manualCancelled),
      showStatusRibbon: record.showStatusRibbon !== false,
      paymentAccountId,
      showBankAccount: record.showBankAccount !== false,
      bankAccountSnapshot,
      invoiceDate,
      dueDate,
      clientId,
      clientName,
      clientAddress,
      items,
      credit,
      transactions,
    },
  };
}

export function validateMarkPaidInput(
  payload: unknown
):
  | {
      ok: true;
      data: {
        date: string;
        gateway: string;
        destination?: string;
        transactionId: string;
        amount: number;
      };
    }
  | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid payment payload." };
  }
  const record = payload as Record<string, unknown>;
  const date = typeof record.date === "string" ? record.date.trim() : "";
  if (!DATE_YYYY_MM_DD.test(date)) {
    return { ok: false, error: "Transaction date must be in YYYY-MM-DD format." };
  }
  const gateway =
    typeof record.gateway === "string" ? record.gateway.trim().slice(0, 120) : "";
  if (!gateway) {
    return { ok: false, error: "Payment gateway is required." };
  }
  const destination =
    typeof record.destination === "string"
      ? record.destination.trim().slice(0, 180)
      : "";
  const transactionId =
    typeof record.transactionId === "string"
      ? record.transactionId.trim().slice(0, 120)
      : "";
  const amount = Number(record.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Payment amount must be greater than zero." };
  }
  return {
    ok: true,
    data: {
      date,
      gateway,
      destination: destination || undefined,
      transactionId,
      amount,
    },
  };
}

export function validateInvoiceClientInput(
  payload: unknown
): { ok: true; data: { name: string; address: string } } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid client payload." };
  }
  const record = payload as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (!name) {
    return { ok: false, error: "Client name is required." };
  }
  if (name.length > 160) {
    return { ok: false, error: "Client name must be 160 characters or fewer." };
  }
  const address =
    typeof record.address === "string"
      ? record.address.trim().slice(0, 600)
      : "";
  return { ok: true, data: { name, address } };
}

export function normalizeCurrencyFormat(value: unknown): CurrencyFormat {
  if (
    typeof value === "string" &&
    (CURRENCY_FORMATS as readonly string[]).includes(value)
  ) {
    return value as CurrencyFormat;
  }
  return "WHMCS_IDR";
}

export function validateInvoiceSettingsInput(
  payload: unknown
): { ok: true; data: InvoiceSettings } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid settings payload." };
  }
  const record = payload as Record<string, unknown>;
  const issuerName =
    typeof record.issuerName === "string" ? record.issuerName.trim() : "";
  if (!issuerName) {
    return { ok: false, error: "Issuer name is required." };
  }
  if (issuerName.length > 120) {
    return { ok: false, error: "Issuer name must be 120 characters or fewer." };
  }
  const issuerSubtitle =
    typeof record.issuerSubtitle === "string"
      ? record.issuerSubtitle.trim().slice(0, 160)
      : "";
  const logoDataUrl =
    typeof record.logoDataUrl === "string"
      ? record.logoDataUrl.trim().slice(0, 200_000)
      : "";
  if (
    logoDataUrl &&
    !logoDataUrl.startsWith("data:image/") &&
    !logoDataUrl.startsWith("https://") &&
    !logoDataUrl.startsWith("http://")
  ) {
    return {
      ok: false,
      error: "Logo override must be an image data URL or http(s) URL.",
    };
  }

  const startingNumber = Number(record.startingNumber);
  if (
    !Number.isInteger(startingNumber) ||
    startingNumber < 1 ||
    startingNumber > 999_999_999
  ) {
    return {
      ok: false,
      error: "Starting invoice number must be a positive integer.",
    };
  }

  const paymentAccounts: PaymentAccount[] = [];
  if (Array.isArray(record.paymentAccounts)) {
    for (const rawAcc of record.paymentAccounts.slice(0, 30)) {
      if (!rawAcc || typeof rawAcc !== "object") continue;
      const obj = rawAcc as Record<string, unknown>;
      const label =
        typeof obj.label === "string" ? obj.label.trim().slice(0, 120) : "";
      const bankName =
        typeof obj.bankName === "string" ? obj.bankName.trim().slice(0, 80) : "";
      const accountName =
        typeof obj.accountName === "string"
          ? obj.accountName.trim().slice(0, 120)
          : "";
      const accountNumber =
        typeof obj.accountNumber === "string"
          ? obj.accountNumber.trim().slice(0, 80)
          : "";
      if (!label && !bankName) continue;
      paymentAccounts.push({
        id:
          typeof obj.id === "string" && obj.id.trim()
            ? obj.id.trim().slice(0, 64)
            : crypto.randomUUID(),
        label: label || bankName,
        bankName: bankName || label,
        accountName,
        accountNumber,
        isDefault: Boolean(obj.isDefault),
      });
    }
  }

  return {
    ok: true,
    data: {
      issuerName,
      issuerSubtitle,
      logoDataUrl,
      currencyFormat: normalizeCurrencyFormat(record.currencyFormat),
      startingNumber,
      paymentAccounts,
    },
  };
}
