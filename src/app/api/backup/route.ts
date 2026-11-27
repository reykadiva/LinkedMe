import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  AppStorageError,
  importLinksBatch,
  listAllLinks,
} from "@/lib/redis";
import type { ExportBundle, LinkItem } from "@/lib/types";
import { coerceImportedLink } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const links = await listAllLinks();
    const bundle: ExportBundle = {
      app: "LinkedMe",
      version: 1,
      exportedAt: new Date().toISOString(),
      count: links.length,
      links,
    };

    const dateStamp = bundle.exportedAt.slice(0, 10);
    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="linkedme-backup-${dateStamp}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Gagal mengekspor backup JSON." },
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
    return NextResponse.json(
      { error: "File JSON tidak valid atau rusak." },
      { status: 400 }
    );
  }

  let rawList: unknown[] | null = null;
  let mode: "merge" | "replace" = "merge";

  if (Array.isArray(body)) {
    rawList = body;
  } else if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    if (Array.isArray(obj.links)) {
      rawList = obj.links;
    }
    if (obj.mode === "replace" || obj.mode === "merge") {
      mode = obj.mode;
    }
  }

  if (!rawList) {
    return NextResponse.json(
      {
        error:
          "Struktur backup tidak dikenali. Gunakan array link atau objek dengan properti 'links'.",
      },
      { status: 400 }
    );
  }

  if (rawList.length > 1000) {
    return NextResponse.json(
      { error: "Maksimal 1000 link dalam sekali proses impor." },
      { status: 400 }
    );
  }

  if (rawList.length === 0) {
    return NextResponse.json(
      { error: "File backup tidak berisi data link." },
      { status: 400 }
    );
  }

  const validItems: LinkItem[] = [];
  const seenSlugs = new Set<string>();
  let invalidCount = 0;

  for (const entry of rawList) {
    const parsed = coerceImportedLink(entry);
    if (!parsed.ok) {
      invalidCount++;
      continue;
    }
    if (seenSlugs.has(parsed.item.slug)) {
      invalidCount++;
      continue;
    }
    seenSlugs.add(parsed.item.slug);
    validItems.push(parsed.item);
  }

  if (validItems.length === 0) {
    return NextResponse.json(
      {
        error:
          "Tidak ada entri link valid yang dapat diimpor. Periksa judul, URL, dan slug pada file JSON.",
      },
      { status: 400 }
    );
  }

  try {
    const summary = await importLinksBatch(validItems, mode);
    return NextResponse.json({
      ...summary,
      invalidCount,
      mode,
    });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Gagal mengimpor data ke Upstash Redis." },
      { status: 500 }
    );
  }
}
