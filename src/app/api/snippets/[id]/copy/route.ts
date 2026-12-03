import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { AppStorageError } from "@/lib/redis";
import { recordSnippetCopy } from "@/lib/snippets";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Invalid snippet ID." }, { status: 400 });
  }

  try {
    const snippet = await recordSnippetCopy(id);
    return NextResponse.json({ snippet });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to record snippet copy." },
      { status: 500 }
    );
  }
}
