import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  createInvoice,
  getInvoiceSettings,
  listAllInvoiceClients,
  listAllInvoices,
  peekNextInvoiceNumber,
} from "@/lib/invoices";
import { AppStorageError } from "@/lib/redis";
import { validateInvoiceInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const [invoices, settings, clients, nextNumber] = await Promise.all([
      listAllInvoices(),
      getInvoiceSettings(),
      listAllInvoiceClients(),
      peekNextInvoiceNumber(),
    ]);
    return NextResponse.json({ invoices, settings, clients, nextNumber });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to load invoices from Upstash Redis." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const validated = validateInvoiceInput(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const [invoice, nextNumber] = await Promise.all([
      createInvoice(validated.data),
      peekNextInvoiceNumber(),
    ]);
    return NextResponse.json({ invoice, nextNumber }, { status: 201 });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to create invoice in Upstash Redis." },
      { status: 500 }
    );
  }
}
