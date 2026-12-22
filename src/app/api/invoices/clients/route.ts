import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createInvoiceClient, listAllInvoiceClients } from "@/lib/invoices";
import { AppStorageError } from "@/lib/redis";
import { validateInvoiceClientInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const clients = await listAllInvoiceClients();
    return NextResponse.json({ clients });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to load saved clients." },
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

  const validated = validateInvoiceClientInput(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const client = await createInvoiceClient(validated.data);
    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to save client." },
      { status: 500 }
    );
  }
}
