import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  AppStorageError,
  deleteLink,
  getLinkById,
  updateLink,
} from "@/lib/redis";
import { validateLinkInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "ID link tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Data pembaruan tidak valid." },
      { status: 400 }
    );
  }

  try {
    const record = body as Record<string, unknown>;
    const keys = Object.keys(record);

    // Fast path for single-click pin toggle.
    if (keys.length === 1 && typeof record.pinned === "boolean") {
      const link = await updateLink(id, { pinned: record.pinned });
      return NextResponse.json({ link });
    }

    const existing = await getLinkById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Data link tidak ditemukan." },
        { status: 404 }
      );
    }

    const mergedCandidate = {
      title: record.title ?? existing.title,
      url: record.url ?? existing.url,
      slug: record.slug ?? existing.slug,
      category: record.category ?? existing.category,
      tags: record.tags ?? existing.tags,
      note: record.note ?? existing.note,
      pinned:
        typeof record.pinned === "boolean" ? record.pinned : existing.pinned,
    };

    const validated = validateLinkInput(mergedCandidate);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const link = await updateLink(id, validated.data);
    return NextResponse.json({ link });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Gagal memperbarui data link." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "ID link tidak valid." }, { status: 400 });
  }

  try {
    await deleteLink(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Gagal menghapus data link." },
      { status: 500 }
    );
  }
}
