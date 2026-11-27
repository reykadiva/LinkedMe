import { NextResponse, type NextRequest } from "next/server";
import { AppStorageError, recordShortlinkVisit } from "@/lib/redis";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderNotFoundHtml(slug: string, message: string, status: number) {
  const safeSlug = escapeHtml(slug);
  const safeMessage = escapeHtml(message);
  const html = `<!doctype html>
<html lang="id" style="color-scheme: dark;">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${status} · LinkedMe Shortlink</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #09090B;
      color: #F4F4F6;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    main {
      width: 100%;
      max-width: 440px;
      background: #111115;
      border: 1px solid #2A2A32;
      border-radius: 10px;
      padding: 28px;
    }
    .code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      color: #9494A1;
      margin-bottom: 10px;
    }
    h1 {
      font-size: 20px;
      line-height: 1.35;
      margin-bottom: 10px;
      font-weight: 600;
    }
    p {
      font-size: 14px;
      line-height: 1.6;
      color: #BDBDC7;
      margin-bottom: 22px;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: #18181E;
      border: 1px solid #2A2A32;
      padding: 2px 6px;
      border-radius: 4px;
      color: #F4F4F6;
    }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 16px;
      border-radius: 6px;
      background: #F4F4F6;
      color: #09090B;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }
    a:focus-visible {
      outline: 2px solid #F4F4F6;
      outline-offset: 3px;
    }
  </style>
</head>
<body>
  <main>
    <div class="code">HTTP ${status} · /go/${safeSlug}</div>
    <h1>Shortlink tidak ditemukan</h1>
    <p>${safeMessage} Path <code>/go/${safeSlug}</code> belum terdaftar atau sudah dihapus dari direktori LinkedMe.</p>
    <a href="/">Buka Dashboard LinkedMe</a>
  </main>
</body>
</html>`;

  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { slug } = await context.params;

  try {
    const visited = await recordShortlinkVisit(slug);
    if (!visited) {
      return renderNotFoundHtml(
        slug,
        "Tujuan pengalihan tidak tersedia.",
        404
      );
    }

    return NextResponse.redirect(visited.url, {
      status: 307,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Referrer-Policy": "strict-origin-when-cross-origin",
      },
    });
  } catch (err) {
    if (err instanceof AppStorageError) {
      return renderNotFoundHtml(slug, err.message, err.status);
    }
    return renderNotFoundHtml(
      slug,
      "Terjadi gangguan saat membaca penyimpanan Redis.",
      500
    );
  }
}
