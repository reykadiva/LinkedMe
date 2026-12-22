"use client";

import { useEffect, useRef, useState } from "react";
import type {
  CurrencyFormat,
  InvoiceClient,
  InvoiceSettings,
  PaymentAccount,
} from "@/lib/types";
import { CloseIcon, EditIcon, PlusIcon, TrashIcon } from "./Icons";

interface InvoiceSettingsModalProps {
  open: boolean;
  settings: InvoiceSettings;
  clients: InvoiceClient[];
  onClose: () => void;
  onSettingsSaved: (settings: InvoiceSettings, nextNumber: string) => void;
  onClientsChanged: (clients: InvoiceClient[]) => void;
  onNotify: (msg: string) => void;
}

export function InvoiceSettingsModal({
  open,
  settings,
  clients,
  onClose,
  onSettingsSaved,
  onClientsChanged,
  onNotify,
}: InvoiceSettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [issuerName, setIssuerName] = useState(settings.issuerName);
  const [issuerSubtitle, setIssuerSubtitle] = useState(settings.issuerSubtitle);
  const [logoDataUrl, setLogoDataUrl] = useState(settings.logoDataUrl);
  const [currencyFormat, setCurrencyFormat] = useState<CurrencyFormat>(
    settings.currencyFormat
  );
  const [startingNumber, setStartingNumber] = useState(
    String(settings.startingNumber)
  );
  const [paymentAccounts, setPaymentAccounts] = useState<PaymentAccount[]>(
    settings.paymentAccounts ?? []
  );
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [accLabel, setAccLabel] = useState("");
  const [accBankName, setAccBankName] = useState("");
  const [accHolder, setAccHolder] = useState("");
  const [accNumber, setAccNumber] = useState("");
  const [accDefault, setAccDefault] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newClientName, setNewClientName] = useState("");
  const [newClientAddress, setNewClientAddress] = useState("");
  const [addingClient, setAddingClient] = useState(false);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setIssuerName(settings.issuerName);
      setIssuerSubtitle(settings.issuerSubtitle);
      setLogoDataUrl(settings.logoDataUrl);
      setCurrencyFormat(settings.currencyFormat);
      setStartingNumber(String(settings.startingNumber));
      setPaymentAccounts(settings.paymentAccounts ?? []);
      setEditingAccId(null);
      setAccLabel("");
      setAccBankName("");
      setAccHolder("");
      setAccNumber("");
      setAccDefault(false);
      setError(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, settings]);

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 150 * 1024) {
      setError("Logo image must be 150 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function persistSettings(accountsOverride?: PaymentAccount[]) {
    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/invoices/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issuerName,
          issuerSubtitle,
          logoDataUrl,
          currencyFormat,
          startingNumber: Number(startingNumber),
          paymentAccounts: accountsOverride ?? paymentAccounts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to save settings.");
        return false;
      }
      onSettingsSaved(data.settings, data.nextNumber);
      setPaymentAccounts(data.settings.paymentAccounts ?? []);
      return true;
    } catch {
      setError("Network error while saving settings.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const ok = await persistSettings();
    if (ok) {
      onNotify("Invoice settings updated.");
      onClose();
    }
  }

  function resetAccountForm() {
    setEditingAccId(null);
    setAccLabel("");
    setAccBankName("");
    setAccHolder("");
    setAccNumber("");
    setAccDefault(false);
  }

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!accLabel.trim() && !accBankName.trim()) {
      setError("Enter a label or bank/method name for the payment account.");
      return;
    }
    const cleanAcc: PaymentAccount = {
      id: editingAccId || crypto.randomUUID(),
      label: (accLabel.trim() || accBankName.trim()).slice(0, 120),
      bankName: (accBankName.trim() || accLabel.trim()).slice(0, 80),
      accountName: accHolder.trim().slice(0, 120),
      accountNumber: accNumber.trim().slice(0, 80),
      isDefault: accDefault || paymentAccounts.length === 0,
    };

    const nextAccounts = editingAccId
      ? paymentAccounts.map((a) => {
          if (a.id === editingAccId) return cleanAcc;
          return cleanAcc.isDefault ? { ...a, isDefault: false } : a;
        })
      : [
          ...paymentAccounts.map((a) =>
            cleanAcc.isDefault ? { ...a, isDefault: false } : a
          ),
          cleanAcc,
        ];

    const ok = await persistSettings(nextAccounts);
    if (ok) {
      resetAccountForm();
      onNotify(
        editingAccId
          ? `Updated payment account "${cleanAcc.label}".`
          : `Added payment account "${cleanAcc.label}".`
      );
    }
  }

  async function handleSetDefaultAccount(id: string) {
    const nextAccounts = paymentAccounts.map((a) => ({
      ...a,
      isDefault: a.id === id,
    }));
    const ok = await persistSettings(nextAccounts);
    if (ok) onNotify("Default payment account updated.");
  }

  async function handleDeleteAccount(id: string) {
    const filtered = paymentAccounts.filter((a) => a.id !== id);
    if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
      filtered[0] = { ...filtered[0], isDefault: true };
    }
    const ok = await persistSettings(filtered);
    if (ok) {
      if (editingAccId === id) resetAccountForm();
      onNotify("Payment account removed.");
    }
  }

  async function handleAddClient(e: React.FormEvent) {
    e.preventDefault();
    if (!newClientName.trim()) return;
    setAddingClient(true);
    setError(null);

    try {
      const res = await fetch("/api/invoices/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newClientName.trim(),
          address: newClientAddress.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to save client.");
        return;
      }
      const next = [...clients, data.client].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      onClientsChanged(next);
      setNewClientName("");
      setNewClientAddress("");
      onNotify(`Saved client "${data.client.name}".`);
    } catch {
      setError("Network error while saving client.");
    } finally {
      setAddingClient(false);
    }
  }

  async function handleDeleteClient(id: string) {
    setDeletingClientId(id);
    setError(null);
    try {
      const res = await fetch(`/api/invoices/clients/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data?.error || "Failed to delete client.");
        return;
      }
      onClientsChanged(clients.filter((c) => c.id !== id));
      onNotify("Client removed.");
    } catch {
      setError("Network error while deleting client.");
    } finally {
      setDeletingClientId(null);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="invoice-settings-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-2xl rounded-lg border border-[#636370] bg-[#111115] text-[#F4F4F6] shadow-2xl"
    >
      <div className="p-5 sm:p-6 space-y-6 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="invoice-settings-title"
              className="text-base font-semibold text-[#F4F4F6]"
            >
              Invoice Settings &amp; Saved Clients
            </h2>
            <p className="text-xs text-[#9494A1] mt-1">
              Configure issuer profile, currency formatting, invoice numbering, and reusable client addresses.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice settings"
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

        <form onSubmit={handleSaveSettings} className="space-y-4 border-b border-[#2A2A32] pb-6">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9494A1]">
            Issuer Profile
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="settings-issuer-name"
                className="block text-xs font-medium text-[#BDBDC7] mb-1"
              >
                Issuer Name
              </label>
              <input
                id="settings-issuer-name"
                type="text"
                required
                value={issuerName}
                onChange={(e) => setIssuerName(e.target.value)}
                className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6]"
              />
            </div>

            <div>
              <label
                htmlFor="settings-issuer-subtitle"
                className="block text-xs font-medium text-[#BDBDC7] mb-1"
              >
                Subtitle / Domain
              </label>
              <input
                id="settings-issuer-subtitle"
                type="text"
                value={issuerSubtitle}
                onChange={(e) => setIssuerSubtitle(e.target.value)}
                placeholder="archiesolutions.id"
                className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
              />
            </div>

            <div>
              <label
                htmlFor="settings-currency"
                className="block text-xs font-medium text-[#BDBDC7] mb-1"
              >
                Currency Format
              </label>
              <select
                id="settings-currency"
                value={currencyFormat}
                onChange={(e) =>
                  setCurrencyFormat(e.target.value as CurrencyFormat)
                }
                className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6]"
              >
                <option value="WHMCS_IDR">WHMCS IDR (Rp10,000-)</option>
                <option value="STANDARD_IDR">Standard IDR (Rp 10.000)</option>
                <option value="USD">USD ($10.00)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-start-num"
                className="block text-xs font-medium text-[#BDBDC7] mb-1"
              >
                Starting Invoice Number
              </label>
              <input
                id="settings-start-num"
                type="number"
                min={1}
                step={1}
                required
                value={startingNumber}
                onChange={(e) => setStartingNumber(e.target.value)}
                className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 font-mono text-sm text-[#F4F4F6]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-logo-override"
              className="block text-xs font-medium text-[#BDBDC7] mb-1"
            >
              Optional Logo Override (PNG/JPG URL or upload, leave empty for default Archie emblem)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="settings-logo-override"
                type="text"
                value={logoDataUrl}
                onChange={(e) => setLogoDataUrl(e.target.value)}
                placeholder="https://... or upload an image"
                className="flex-1 min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-xs font-mono text-[#F4F4F6] placeholder:text-[#9494A1]"
              />
              <label className="inline-flex items-center justify-center min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#2A2A32]">
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
              </label>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl("")}
                  className="min-h-11 rounded-md border border-[#2A2A32] bg-[#18181E] px-3 text-xs text-[#BDBDC7] hover:text-[#F4F4F6]"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-md bg-[#F4F4F6] px-4 py-2 text-sm font-semibold text-[#09090B] hover:bg-white disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Profile Settings"}
            </button>
          </div>
        </form>

        {/* Saved Payment Accounts Manager */}
        <div className="space-y-3.5 border-b border-[#2A2A32] pb-6">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9494A1]">
            Saved Payment Accounts ({paymentAccounts.length})
          </h3>

          <form
            onSubmit={handleSaveAccount}
            className="space-y-2.5 rounded-md border border-[#2A2A32] bg-[#09090B] p-3.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="acc-label"
                  className="block text-xs font-medium text-[#BDBDC7] mb-1"
                >
                  Display Label
                </label>
                <input
                  id="acc-label"
                  type="text"
                  value={accLabel}
                  onChange={(e) => setAccLabel(e.target.value)}
                  placeholder="e.g. BCA (Bank Transfer)"
                  className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 py-1.5 text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>
              <div>
                <label
                  htmlFor="acc-bank-name"
                  className="block text-xs font-medium text-[#BDBDC7] mb-1"
                >
                  Bank / Method Name
                </label>
                <input
                  id="acc-bank-name"
                  type="text"
                  value={accBankName}
                  onChange={(e) => setAccBankName(e.target.value)}
                  placeholder="e.g. BCA / QRIS"
                  className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 py-1.5 text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>
              <div>
                <label
                  htmlFor="acc-holder"
                  className="block text-xs font-medium text-[#BDBDC7] mb-1"
                >
                  Account Holder Name
                </label>
                <input
                  id="acc-holder"
                  type="text"
                  value={accHolder}
                  onChange={(e) => setAccHolder(e.target.value)}
                  placeholder="Account owner name"
                  className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 py-1.5 text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>
              <div>
                <label
                  htmlFor="acc-number"
                  className="block text-xs font-medium text-[#BDBDC7] mb-1"
                >
                  Account Number (Optional for QRIS)
                </label>
                <input
                  id="acc-number"
                  type="text"
                  value={accNumber}
                  onChange={(e) => setAccNumber(e.target.value)}
                  placeholder="Account or VA number"
                  className="w-full min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 py-1.5 font-mono text-xs text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#BDBDC7]">
                <input
                  type="checkbox"
                  checked={accDefault}
                  onChange={(e) => setAccDefault(e.target.checked)}
                  className="rounded border-[#636370]"
                />
                <span>Set as default account</span>
              </label>

              <div className="flex items-center gap-2">
                {editingAccId && (
                  <button
                    type="button"
                    onClick={resetAccountForm}
                    className="min-h-9 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs text-[#BDBDC7] hover:text-[#F4F4F6]"
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 min-h-9 rounded-md border border-[#636370] bg-[#18181E] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#2A2A32] disabled:opacity-50"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  <span>
                    {editingAccId ? "Update Account" : "Add Payment Account"}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {paymentAccounts.length === 0 ? (
            <p className="text-xs text-[#9494A1] py-1">
              No saved payment accounts yet. Add bank or e-wallet details above to display them on invoices.
            </p>
          ) : (
            <ul className="divide-y divide-[#2A2A32] rounded-md border border-[#2A2A32] bg-[#09090B]">
              {paymentAccounts.map((acc) => (
                <li
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {acc.label}
                      </span>
                      {acc.isDefault && (
                        <span className="rounded border border-[#F2AC34] bg-[#261E07] px-1.5 py-0.5 text-[10px] font-medium text-[#FDE047]">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#9494A1] mt-0.5">
                      {[acc.bankName, acc.accountNumber, acc.accountName]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!acc.isDefault && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSetDefaultAccount(acc.id)}
                        className="min-h-9 rounded-md border border-[#2A2A32] bg-[#18181E] px-2.5 text-[11px] text-[#BDBDC7] hover:text-[#F4F4F6]"
                      >
                        Set Default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAccId(acc.id);
                        setAccLabel(acc.label);
                        setAccBankName(acc.bankName);
                        setAccHolder(acc.accountName);
                        setAccNumber(acc.accountNumber);
                        setAccDefault(acc.isDefault);
                      }}
                      aria-label={`Edit payment account ${acc.label}`}
                      className="inline-flex items-center justify-center min-w-9 min-h-9 rounded-md border border-[#2A2A32] bg-[#18181E] text-[#BDBDC7] hover:text-[#F4F4F6]"
                    >
                      <EditIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteAccount(acc.id)}
                      aria-label={`Delete payment account ${acc.label}`}
                      className="inline-flex items-center justify-center min-w-9 min-h-9 rounded-md border border-[#2A2A32] bg-[#18181E] text-[#FCA5A5] hover:border-[#EF4444]"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Saved Clients Manager */}
        <div className="space-y-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9494A1]">
            Saved Clients ({clients.length})
          </h3>

          <form onSubmit={handleAddClient} className="space-y-2.5 rounded-md border border-[#2A2A32] bg-[#09090B] p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="new-client-name"
                  className="block text-xs font-medium text-[#BDBDC7] mb-1"
                >
                  Client Name
                </label>
                <input
                  id="new-client-name"
                  type="text"
                  required
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="Client or company name"
                  className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>
              <div>
                <label
                  htmlFor="new-client-address"
                  className="block text-xs font-medium text-[#BDBDC7] mb-1"
                >
                  Address
                </label>
                <textarea
                  id="new-client-address"
                  rows={2}
                  value={newClientAddress}
                  onChange={(e) => setNewClientAddress(e.target.value)}
                  placeholder="Street, city, postal code, country"
                  className="w-full rounded-md border border-[#636370] bg-[#18181E] px-3 py-2 text-sm text-[#F4F4F6] placeholder:text-[#9494A1]"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={addingClient}
                className="inline-flex items-center gap-1.5 min-h-10 rounded-md border border-[#636370] bg-[#18181E] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] hover:bg-[#2A2A32] disabled:opacity-50"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span>{addingClient ? "Adding..." : "Add Saved Client"}</span>
              </button>
            </div>
          </form>

          {clients.length === 0 ? (
            <p className="text-xs text-[#9494A1] py-2">
              No saved clients yet. Add one above or save directly from the invoice editor.
            </p>
          ) : (
            <ul className="divide-y divide-[#2A2A32] rounded-md border border-[#2A2A32] bg-[#09090B]">
              {clients.map((client) => (
                <li
                  key={client.id}
                  className="flex items-start justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F4F4F6]">
                      {client.name}
                    </p>
                    {client.address && (
                      <p className="text-xs text-[#9494A1] whitespace-pre-line mt-0.5">
                        {client.address}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={deletingClientId === client.id}
                    onClick={() => handleDeleteClient(client.id)}
                    aria-label={`Delete saved client ${client.name}`}
                    className="inline-flex items-center justify-center min-w-10 min-h-10 rounded-md border border-[#2A2A32] bg-[#18181E] text-[#FCA5A5] hover:border-[#EF4444] disabled:opacity-50"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}
