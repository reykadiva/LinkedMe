import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { deleteInvoiceClient } from "@/lib/invoices";
import { AppStorageError } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing client ID." }, { status: 400 });
  }

  try {
    await deleteInvoiceClient(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to delete saved client." },
      { status: 500 }
    );
  }
}
