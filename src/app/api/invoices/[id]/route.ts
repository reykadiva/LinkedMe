import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { deleteInvoice, updateInvoice } from "@/lib/invoices";
import { AppStorageError } from "@/lib/redis";
import { validateInvoiceInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing invoice ID." }, { status: 400 });
  }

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
    const invoice = await updateInvoice(id, validated.data);
    return NextResponse.json({ invoice });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to update invoice." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing invoice ID." }, { status: 400 });
  }

  try {
    await deleteInvoice(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to delete invoice." },
      { status: 500 }
    );
  }
}
