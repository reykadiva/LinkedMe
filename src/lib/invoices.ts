import {
  addDaysDateInput,
  computeInvoiceTotalsAndStatus,
  DEFAULT_INVOICE_SETTINGS,
  getTodayDateInput,
  normalizeLineItem,
} from "./invoice-utils";
import { AppStorageError, getStore } from "./redis";
import type {
  BankAccountInfo,
  InvoiceClient,
  InvoiceItem,
  InvoiceSettings,
  PaymentAccount,
} from "./types";
import {
  normalizeCurrencyFormat,
  type ValidatedInvoiceInput,
} from "./validation";

// Invoice data lives in its own isolated Redis namespace so links and snippets keys stay untouched.
export const INVOICE_KEYS = {
  allIds: "linkedme:invoices:ids",
  invoice: (id: string) => `linkedme:invoices:item:${id}`,
  settings: "linkedme:invoice_settings",
  clientIds: "linkedme:invoice_clients:ids",
  client: (id: string) => `linkedme:invoice_clients:item:${id}`,
  counter: "linkedme:invoice_counter",
} as const;

function normalizeStoredBankAccount(
  raw: unknown
): BankAccountInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const bankName = typeof obj.bankName === "string" ? obj.bankName.trim() : "";
  const accountName =
    typeof obj.accountName === "string" ? obj.accountName.trim() : "";
  const accountNumber =
    typeof obj.accountNumber === "string" ? obj.accountNumber.trim() : "";
  if (!bankName && !accountName && !accountNumber) return null;
  return { bankName, accountName, accountNumber };
}

function normalizeStoredInvoice(raw: InvoiceItem): InvoiceItem {
  const items = Array.isArray(raw.items)
    ? raw.items.map((item) => normalizeLineItem(item))
    : [];
  const transactions = Array.isArray(raw.transactions) ? raw.transactions : [];
  const credit =
    typeof raw.credit === "number" && Number.isFinite(raw.credit) && raw.credit > 0
      ? raw.credit
      : 0;
  const manualCancelled = Boolean(raw.manualCancelled);
  const computed = computeInvoiceTotalsAndStatus({
    items,
    credit,
    transactions,
    manualCancelled,
  });

  return {
    id: raw.id,
    number: typeof raw.number === "string" && raw.number ? raw.number : "100001",
    status: computed.status,
    manualCancelled,
    showStatusRibbon: raw.showStatusRibbon !== false,
    paymentAccountId:
      typeof raw.paymentAccountId === "string" && raw.paymentAccountId
        ? raw.paymentAccountId
        : null,
    showBankAccount: raw.showBankAccount !== false,
    bankAccountSnapshot: normalizeStoredBankAccount(raw.bankAccountSnapshot),
    invoiceDate:
      typeof raw.invoiceDate === "string" ? raw.invoiceDate : getTodayDateInput(),
    dueDate: typeof raw.dueDate === "string" ? raw.dueDate : getTodayDateInput(),
    clientId: typeof raw.clientId === "string" ? raw.clientId : null,
    clientName: typeof raw.clientName === "string" ? raw.clientName : "",
    clientAddress: typeof raw.clientAddress === "string" ? raw.clientAddress : "",
    items,
    credit,
    transactions,
    subTotal: computed.subTotal,
    total: computed.total,
    balance: computed.balance,
    createdAt:
      typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    updatedAt:
      typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
  };
}

export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  const store = getStore();
  const raw = await store.get<Partial<InvoiceSettings>>(INVOICE_KEYS.settings);
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_INVOICE_SETTINGS, paymentAccounts: [] };
  }
  const paymentAccounts: PaymentAccount[] = Array.isArray(raw.paymentAccounts)
    ? raw.paymentAccounts
        .filter((acc): acc is PaymentAccount => Boolean(acc && typeof acc === "object"))
        .map((acc) => ({
          id: typeof acc.id === "string" && acc.id ? acc.id : crypto.randomUUID(),
          label: typeof acc.label === "string" ? acc.label : "",
          bankName: typeof acc.bankName === "string" ? acc.bankName : "",
          accountName: typeof acc.accountName === "string" ? acc.accountName : "",
          accountNumber:
            typeof acc.accountNumber === "string" ? acc.accountNumber : "",
          isDefault: Boolean(acc.isDefault),
        }))
        .filter((acc) => acc.label || acc.bankName)
    : [];
  return {
    issuerName:
      typeof raw.issuerName === "string" && raw.issuerName.trim()
        ? raw.issuerName.trim()
        : DEFAULT_INVOICE_SETTINGS.issuerName,
    issuerSubtitle:
      typeof raw.issuerSubtitle === "string"
        ? raw.issuerSubtitle.trim()
        : DEFAULT_INVOICE_SETTINGS.issuerSubtitle,
    logoDataUrl:
      typeof raw.logoDataUrl === "string" ? raw.logoDataUrl.trim() : "",
    currencyFormat: normalizeCurrencyFormat(raw.currencyFormat),
    startingNumber:
      typeof raw.startingNumber === "number" &&
      Number.isInteger(raw.startingNumber) &&
      raw.startingNumber >= 1
        ? raw.startingNumber
        : DEFAULT_INVOICE_SETTINGS.startingNumber,
    paymentAccounts,
  };
}

export async function saveInvoiceSettings(
  next: InvoiceSettings
): Promise<InvoiceSettings> {
  const store = getStore();
  await store.set(INVOICE_KEYS.settings, next);

  // Ensure counter is at least startingNumber - 1 so the next generated number respects the floor.
  const currentCounter = await store.get<number>(INVOICE_KEYS.counter);
  const currentVal =
    typeof currentCounter === "number" && Number.isFinite(currentCounter)
      ? currentCounter
      : 0;
  if (currentVal < next.startingNumber - 1) {
    await store.set(INVOICE_KEYS.counter, next.startingNumber - 1);
  }
  return next;
}

export async function peekNextInvoiceNumber(): Promise<string> {
  const store = getStore();
  const [settings, currentCounter] = await Promise.all([
    getInvoiceSettings(),
    store.get<number>(INVOICE_KEYS.counter),
  ]);
  const currentVal =
    typeof currentCounter === "number" && Number.isFinite(currentCounter)
      ? currentCounter
      : settings.startingNumber - 1;
  const next = Math.max(settings.startingNumber, currentVal + 1);
  return String(next);
}

async function allocateNextInvoiceNumber(): Promise<string> {
  const store = getStore();
  const settings = await getInvoiceSettings();
  const currentCounter = await store.get<number>(INVOICE_KEYS.counter);
  if (
    currentCounter === null ||
    typeof currentCounter !== "number" ||
    currentCounter < settings.startingNumber - 1
  ) {
    await store.set(INVOICE_KEYS.counter, settings.startingNumber - 1);
  }
  const next = await store.incr(INVOICE_KEYS.counter);
  return String(Math.max(settings.startingNumber, next));
}

export async function listAllInvoices(): Promise<InvoiceItem[]> {
  const store = getStore();
  const ids = await store.smembers(INVOICE_KEYS.allIds);
  if (!ids || ids.length === 0) return [];

  const rawItems = await store.mget<InvoiceItem>(
    ...ids.map((id) => INVOICE_KEYS.invoice(id))
  );

  const items: InvoiceItem[] = [];
  const staleIds: string[] = [];

  ids.forEach((id, idx) => {
    const raw = rawItems[idx];
    if (raw && typeof raw === "object" && typeof raw.id === "string") {
      items.push(normalizeStoredInvoice(raw));
    } else {
      staleIds.push(id);
    }
  });

  if (staleIds.length > 0) {
    await store.srem(INVOICE_KEYS.allIds, ...staleIds);
  }

  items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return items;
}

export async function getInvoiceById(id: string): Promise<InvoiceItem | null> {
  const store = getStore();
  const raw = await store.get<InvoiceItem>(INVOICE_KEYS.invoice(id));
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string") return null;
  return normalizeStoredInvoice(raw);
}

export async function createInvoice(
  input: ValidatedInvoiceInput
): Promise<InvoiceItem> {
  const store = getStore();
  const now = new Date().toISOString();
  const number = input.number || (await allocateNextInvoiceNumber());

  const computed = computeInvoiceTotalsAndStatus({
    items: input.items,
    credit: input.credit,
    transactions: input.transactions,
    manualCancelled: input.manualCancelled,
  });

  const invoice: InvoiceItem = {
    id: crypto.randomUUID(),
    number,
    status: computed.status,
    manualCancelled: input.manualCancelled,
    showStatusRibbon: input.showStatusRibbon,
    paymentAccountId: input.paymentAccountId,
    showBankAccount: input.showBankAccount,
    bankAccountSnapshot: input.bankAccountSnapshot,
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    clientId: input.clientId,
    clientName: input.clientName,
    clientAddress: input.clientAddress,
    items: input.items,
    credit: input.credit,
    transactions: input.transactions,
    subTotal: computed.subTotal,
    total: computed.total,
    balance: computed.balance,
    createdAt: now,
    updatedAt: now,
  };

  await store.set(INVOICE_KEYS.invoice(invoice.id), invoice);
  await store.sadd(INVOICE_KEYS.allIds, invoice.id);
  return invoice;
}

export async function updateInvoice(
  id: string,
  input: ValidatedInvoiceInput
): Promise<InvoiceItem> {
  const existing = await getInvoiceById(id);
  if (!existing) {
    throw new AppStorageError("Invoice not found.", 404);
  }

  const computed = computeInvoiceTotalsAndStatus({
    items: input.items,
    credit: input.credit,
    transactions: input.transactions,
    manualCancelled: input.manualCancelled,
  });

  const updated: InvoiceItem = {
    ...existing,
    number: input.number || existing.number,
    status: computed.status,
    manualCancelled: input.manualCancelled,
    showStatusRibbon: input.showStatusRibbon,
    paymentAccountId: input.paymentAccountId,
    showBankAccount: input.showBankAccount,
    bankAccountSnapshot: input.bankAccountSnapshot,
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    clientId: input.clientId,
    clientName: input.clientName,
    clientAddress: input.clientAddress,
    items: input.items,
    credit: input.credit,
    transactions: input.transactions,
    subTotal: computed.subTotal,
    total: computed.total,
    balance: computed.balance,
    updatedAt: new Date().toISOString(),
  };

  const store = getStore();
  await store.set(INVOICE_KEYS.invoice(id), updated);
  return updated;
}

export async function deleteInvoice(id: string): Promise<void> {
  const existing = await getInvoiceById(id);
  if (!existing) {
    throw new AppStorageError("Invoice not found.", 404);
  }
  const store = getStore();
  await Promise.all([
    store.del(INVOICE_KEYS.invoice(id)),
    store.srem(INVOICE_KEYS.allIds, id),
  ]);
}

export async function markInvoiceAsPaid(
  id: string,
  payment: {
    date: string;
    gateway: string;
    destination?: string;
    transactionId: string;
    amount: number;
  }
): Promise<InvoiceItem> {
  const existing = await getInvoiceById(id);
  if (!existing) {
    throw new AppStorageError("Invoice not found.", 404);
  }

  const nextTransactions = [
    ...existing.transactions,
    {
      id: crypto.randomUUID(),
      date: payment.date,
      gateway: payment.gateway,
      destination: payment.destination,
      transactionId: payment.transactionId,
      amount: payment.amount,
    },
  ];

  const computed = computeInvoiceTotalsAndStatus({
    items: existing.items,
    credit: existing.credit,
    transactions: nextTransactions,
    manualCancelled: false,
  });

  const updated: InvoiceItem = {
    ...existing,
    manualCancelled: false,
    transactions: nextTransactions,
    subTotal: computed.subTotal,
    total: computed.total,
    balance: computed.balance,
    status: computed.status,
    updatedAt: new Date().toISOString(),
  };

  const store = getStore();
  await store.set(INVOICE_KEYS.invoice(id), updated);
  return updated;
}

export async function duplicateInvoice(id: string): Promise<InvoiceItem> {
  const existing = await getInvoiceById(id);
  if (!existing) {
    throw new AppStorageError("Invoice not found.", 404);
  }

  const today = getTodayDateInput();
  const dueDate = addDaysDateInput(today, 14);

  return createInvoice({
    manualCancelled: false,
    showStatusRibbon: existing.showStatusRibbon,
    paymentAccountId: existing.paymentAccountId,
    showBankAccount: existing.showBankAccount,
    bankAccountSnapshot: existing.bankAccountSnapshot,
    invoiceDate: today,
    dueDate,
    clientId: existing.clientId,
    clientName: existing.clientName,
    clientAddress: existing.clientAddress,
    items: existing.items.map((item) => ({
      ...item,
      id: crypto.randomUUID(),
    })),
    credit: existing.credit,
    transactions: [],
  });
}

export async function listAllInvoiceClients(): Promise<InvoiceClient[]> {
  const store = getStore();
  const ids = await store.smembers(INVOICE_KEYS.clientIds);
  if (!ids || ids.length === 0) return [];

  const rawItems = await store.mget<InvoiceClient>(
    ...ids.map((id) => INVOICE_KEYS.client(id))
  );

  const clients: InvoiceClient[] = [];
  const staleIds: string[] = [];

  ids.forEach((id, idx) => {
    const raw = rawItems[idx];
    if (raw && typeof raw === "object" && typeof raw.id === "string") {
      clients.push({
        id: raw.id,
        name: typeof raw.name === "string" ? raw.name : "",
        address: typeof raw.address === "string" ? raw.address : "",
        createdAt:
          typeof raw.createdAt === "string"
            ? raw.createdAt
            : new Date().toISOString(),
        updatedAt:
          typeof raw.updatedAt === "string"
            ? raw.updatedAt
            : new Date().toISOString(),
      });
    } else {
      staleIds.push(id);
    }
  });

  if (staleIds.length > 0) {
    await store.srem(INVOICE_KEYS.clientIds, ...staleIds);
  }

  clients.sort((a, b) => a.name.localeCompare(b.name));
  return clients;
}

export async function createInvoiceClient(input: {
  name: string;
  address: string;
}): Promise<InvoiceClient> {
  const store = getStore();
  const now = new Date().toISOString();
  const client: InvoiceClient = {
    id: crypto.randomUUID(),
    name: input.name,
    address: input.address,
    createdAt: now,
    updatedAt: now,
  };
  await store.set(INVOICE_KEYS.client(client.id), client);
  await store.sadd(INVOICE_KEYS.clientIds, client.id);
  return client;
}

export async function deleteInvoiceClient(id: string): Promise<void> {
  const store = getStore();
  const existing = await store.get<InvoiceClient>(INVOICE_KEYS.client(id));
  if (!existing) {
    throw new AppStorageError("Client not found.", 404);
  }
  await Promise.all([
    store.del(INVOICE_KEYS.client(id)),
    store.srem(INVOICE_KEYS.clientIds, id),
  ]);
}
