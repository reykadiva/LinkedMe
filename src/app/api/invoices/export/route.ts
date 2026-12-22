import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  getInvoiceSettings,
  listAllInvoiceClients,
  listAllInvoices,
} from "@/lib/invoices";
import { AppStorageError } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const [invoices, clients, settings] = await Promise.all([
      listAllInvoices(),
      listAllInvoiceClients(),
      getInvoiceSettings(),
    ]);

    return NextResponse.json({
      app: "LinkedMe",
      module: "invoices",
      version: 1,
      exportedAt: new Date().toISOString(),
      counts: {
        invoices: invoices.length,
        clients: clients.length,
      },
      settings,
      clients,
      invoices,
    });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to export invoice data." },
      { status: 500 }
    );
  }
}
