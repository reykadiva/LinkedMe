import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { AppStorageError } from "@/lib/redis";
import { createSnippetsBatch, listAllSnippets } from "@/lib/snippets";
import {
  deriveSnippetTitle,
  normalizeSnippetCategory,
  splitSnippetBlocks,
  validateSnippetInput,
} from "@/lib/validation";
import type { ValidatedSnippetInput } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_BULK_BLOCKS = 60;

interface BulkPayload {
  raw?: unknown;
  category?: unknown;
}

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  let body: BulkPayload;
  try {
    body = (await request.json()) as BulkPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (typeof body?.raw !== "string") {
    return NextResponse.json(
      { error: "Pasted snippet text is required." },
      { status: 400 }
    );
  }

  const category = normalizeSnippetCategory(body.category);
  const blocks = splitSnippetBlocks(body.raw).slice(0, MAX_BULK_BLOCKS);

  if (blocks.length === 0) {
    return NextResponse.json(
      {
        error:
          "No snippet text found. Paste at least one block of promo text separated by a line containing ---.",
      },
      { status: 400 }
    );
  }

  const accepted: ValidatedSnippetInput[] = [];
  let skipped = 0;

  for (const block of blocks) {
    const validated = validateSnippetInput({
      title: deriveSnippetTitle(block),
      content: block,
      category,
    });
    if (validated.ok) {
      accepted.push(validated.data);
    } else {
      skipped += 1;
    }
  }

  if (accepted.length === 0) {
    return NextResponse.json(
      { error: "None of the pasted blocks passed validation." },
      { status: 400 }
    );
  }

  try {
    const existing = await listAllSnippets();
    const knownContent = new Set(
      existing.map((item) => item.content.replace(/\s+/g, " ").trim())
    );

    const unique: ValidatedSnippetInput[] = [];
    for (const candidate of accepted) {
      const fingerprint = candidate.content.replace(/\s+/g, " ").trim();
      if (knownContent.has(fingerprint)) {
        skipped += 1;
        continue;
      }
      knownContent.add(fingerprint);
      unique.push(candidate);
    }

    if (unique.length === 0) {
      return NextResponse.json(
        { snippets: [], created: 0, skipped },
        { status: 200 }
      );
    }

    const snippets = await createSnippetsBatch(unique);
    return NextResponse.json(
      { snippets, created: snippets.length, skipped },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to save bulk snippets to Upstash Redis." },
      { status: 500 }
    );
  }
}
