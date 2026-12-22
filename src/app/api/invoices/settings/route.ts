import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  getInvoiceSettings,
  peekNextInvoiceNumber,
  saveInvoiceSettings,
} from "@/lib/invoices";
import { AppStorageError } from "@/lib/redis";
import { validateInvoiceSettingsInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const [settings, nextNumber] = await Promise.all([
      getInvoiceSettings(),
      peekNextInvoiceNumber(),
    ]);
    return NextResponse.json({ settings, nextNumber });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to load invoice settings." },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const validated = validateInvoiceSettingsInput(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const settings = await saveInvoiceSettings(validated.data);
    const nextNumber = await peekNextInvoiceNumber();
    return NextResponse.json({ settings, nextNumber });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to save invoice settings." },
      { status: 500 }
    );
  }
}
