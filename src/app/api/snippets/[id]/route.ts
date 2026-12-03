import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { AppStorageError } from "@/lib/redis";
import { deleteSnippet, getSnippetById, updateSnippet } from "@/lib/snippets";
import { validateSnippetInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Invalid snippet ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Invalid snippet update payload." },
      { status: 400 }
    );
  }

  try {
    const existing = await getSnippetById(id);
    if (!existing) {
      return NextResponse.json({ error: "Snippet not found." }, { status: 404 });
    }

    const record = body as Record<string, unknown>;
    const validated = validateSnippetInput({
      title: record.title ?? existing.title,
      content: record.content ?? existing.content,
      category: record.category ?? existing.category,
    });
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const snippet = await updateSnippet(id, validated.data);
    return NextResponse.json({ snippet });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to update snippet." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Invalid snippet ID." }, { status: 400 });
  }

  try {
    await deleteSnippet(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to delete snippet." },
      { status: 500 }
    );
  }
}
