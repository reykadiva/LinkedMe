export const LINK_CATEGORIES = [
  "Project",
  "Hosting",
  "Database",
  "Panel",
  "Docs",
  "Other",
] as const;

export type LinkCategory = (typeof LINK_CATEGORIES)[number];

export type PingState = "online" | "slow" | "down" | "unchecked";

export interface LinkStatusCheck {
  state: PingState;
  statusCode: number | null;
  latencyMs: number | null;
  checkedAt: string;
  error?: string;
}

export interface LinkItem {
  id: string;
  title: string;
  url: string;
  slug: string;
  category: LinkCategory;
  tags: string[];
  note: string;
  pinned: boolean;
  clicks: number;
  lastAccessedAt: string | null;
  lastCheck: LinkStatusCheck | null;
  createdAt: string;
  updatedAt: string;
}

export interface ValidatedLinkInput {
  title: string;
  url: string;
  slug: string;
  category: LinkCategory;
  tags: string[];
  note: string;
  pinned: boolean;
}

export const SNIPPET_CATEGORIES = [
  "ArkPrem",
  "Restock",
  "Morning",
  "Night",
  "General",
] as const;

export type SnippetCategory = (typeof SNIPPET_CATEGORIES)[number];

export interface SnippetItem {
  id: string;
  title: string;
  content: string;
  category: SnippetCategory;
  copyCount: number;
  lastCopiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ValidatedSnippetInput {
  title: string;
  content: string;
  category: SnippetCategory;
}

export type SortField =
  | "updatedAt"
  | "createdAt"
  | "clicks"
  | "title"
  | "lastAccessedAt";

export type SortOrder = "asc" | "desc";

export interface ExportBundle {
  app: "LinkedMe";
  version: 1;
  exportedAt: string;
  count: number;
  links: LinkItem[];
}

export const INVOICE_STATUSES = [
  "UNPAID",
  "PAID",
  "PARTIAL",
  "CANCELLED",
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const CURRENCY_FORMATS = [
  "WHMCS_IDR",
  "STANDARD_IDR",
  "USD",
] as const;

export type CurrencyFormat = (typeof CURRENCY_FORMATS)[number];

export interface InvoiceLineItem {
  id: string;
  description: string;
  details: string;
  qty: number;
  unitPrice: number;
  amount: number;
}

export interface InvoiceTransaction {
  id: string;
  date: string;
  gateway: string;
  destination?: string;
  transactionId: string;
  amount: number;
}

export interface BankAccountInfo {
  bankName: string;
  accountName: string;
  accountNumber: string;
}

export interface PaymentAccount extends BankAccountInfo {
  id: string;
  label: string;
  isDefault: boolean;
}

export interface InvoiceItem {
  id: string;
  number: string;
  status: InvoiceStatus;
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
  subTotal: number;
  total: number;
  balance: number;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceClient {
  id: string;
  name: string;
  address: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceSettings {
  issuerName: string;
  issuerSubtitle: string;
  logoDataUrl: string;
  currencyFormat: CurrencyFormat;
  startingNumber: number;
  paymentAccounts: PaymentAccount[];
}
