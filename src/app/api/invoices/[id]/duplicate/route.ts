import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { duplicateInvoice, peekNextInvoiceNumber } from "@/lib/invoices";
import { AppStorageError } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function POST(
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
    const invoice = await duplicateInvoice(id);
    const nextNumber = await peekNextInvoiceNumber();
    return NextResponse.json({ invoice, nextNumber }, { status: 201 });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to duplicate invoice." },
      { status: 500 }
    );
  }
}
