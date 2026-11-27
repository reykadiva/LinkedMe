import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { probeUrlStatus, runWithConcurrency } from "@/lib/ping";
import {
  AppStorageError,
  getLinkById,
  listAllLinks,
  saveLinkStatusChecks,
} from "@/lib/redis";
import type { LinkItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_CONCURRENT_PINGS = 6;

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  let requestedIds: string[] | null = null;
  try {
    const body = await request.json();
    if (body && typeof body === "object" && Array.isArray(body.ids)) {
      requestedIds = body.ids.filter(
        (id: unknown): id is string => typeof id === "string" && id.length > 0
      );
    }
  } catch {
    // Empty body triggers bulk check across all stored links.
  }

  try {
    let targets: LinkItem[] = [];

    if (requestedIds && requestedIds.length === 1) {
      const single = await getLinkById(requestedIds[0]);
      if (!single) {
        return NextResponse.json(
          { error: "Link yang ingin dicek tidak ditemukan." },
          { status: 404 }
        );
      }
      targets = [single];
    } else {
      const all = await listAllLinks();
      if (requestedIds && requestedIds.length > 0) {
        const filterSet = new Set(requestedIds);
        targets = all.filter((item) => filterSet.has(item.id));
      } else {
        targets = all;
      }
    }

    if (targets.length === 0) {
      return NextResponse.json({ links: [] });
    }

    const checks = await runWithConcurrency(
      targets,
      MAX_CONCURRENT_PINGS,
      async (item) => ({
        id: item.id,
        check: await probeUrlStatus(item.url),
      })
    );

    const updatedLinks = await saveLinkStatusChecks(checks);
    return NextResponse.json({ links: updatedLinks });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Gagal menjalankan pengecekan status URL." },
      { status: 500 }
    );
  }
}
