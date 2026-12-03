import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { AppStorageError, listAllLinks } from "@/lib/redis";
import { listAllSnippets } from "@/lib/snippets";
import type { LinkItem, SnippetItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const authenticated = await verifySessionToken(
    sessionToken,
    process.env.AUTH_SECRET
  );

  if (!authenticated) {
    redirect("/login");
  }

  let initialLinks: LinkItem[] = [];
  let initialError: string | null = null;

  try {
    initialLinks = await listAllLinks();
  } catch (err) {
    if (err instanceof AppStorageError) {
      initialError = err.message;
    } else {
      initialError = "Failed to load links from Upstash Redis.";
    }
  }

  let initialSnippets: SnippetItem[] = [];
  let initialSnippetsError: string | null = null;

  try {
    initialSnippets = await listAllSnippets();
  } catch (err) {
    if (err instanceof AppStorageError) {
      initialSnippetsError = err.message;
    } else {
      initialSnippetsError = "Failed to load snippets from Upstash Redis.";
    }
  }

  const configuredBaseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ||
    "http://localhost:3000";

  return (
    <DashboardClient
      initialLinks={initialLinks}
      initialError={initialError}
      configuredBaseUrl={configuredBaseUrl}
      initialSnippets={initialSnippets}
      initialSnippetsError={initialSnippetsError}
    />
  );
}
