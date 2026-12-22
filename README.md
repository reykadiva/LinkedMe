# LinkedMe

LinkedMe is a personal link hub, project bookmark manager, daily promo snippet library, and custom shortlink router (`/go/[slug]`) built with Next.js App Router, TypeScript, Tailwind CSS, and Upstash Redis. Designed for daily use by a solo developer, it combines a permanent monochrome dark interface, instant keyboard-driven search, quick rotation of promotional text, server-side HTTP uptime monitoring, and private single-owner session authentication without public signups.

---

## Table of Contents

1. [Overview & Problems Solved](#1-overview--problems-solved)
2. [Feature Summary](#2-feature-summary)
3. [System Architecture & Tech Stack](#3-system-architecture--tech-stack)
4. [Upstash Redis Key Design](#4-upstash-redis-key-design)
5. [Cookie Authentication, Rate Limiting, & SSRF Protection](#5-cookie-authentication-rate-limiting--ssrf-protection)
6. [Directory Structure](#6-directory-structure)
7. [Environment Variables](#7-environment-variables)
8. [Local Setup Guide](#8-local-setup-guide)
9. [Connecting Upstash Redis via Vercel Storage](#9-connecting-upstash-redis-via-vercel-storage)
10. [Deploying to Vercel](#10-deploying-to-vercel)
11. [Roadmap](#11-roadmap)

---

## 1. Overview & Problems Solved

Developers managing multiple repositories, microservices, staging deployments, VPS control panels, cloud database consoles, and internal docs run into three recurring friction points:

1. **Cross-device bookmark fragmentation**: Browser bookmarks stay locked to individual profiles and machines, making them hard to reach when switching workstations or checking a service from mobile.
2. **Long, forgettable internal URLs**: Preview deployments, observability dashboards, and database consoles rarely come with memorable short paths such as `/go/db-prod` or `/go/vps-panel`.
3. **Unknown endpoint health before opening**: Before clicking into a panel or sharing a project URL, you often want to know whether the target is `Online`, `Slow`, or `Down`.

LinkedMe consolidates all three workflows into a lightweight serverless web app. Data is stored in Upstash Redis over HTTP REST, making it compatible with Vercel Serverless and Edge runtimes without persistent TCP connection pools.

---

## 2. Feature Summary

- **Single-owner private authentication**: No public registration or multi-tenant overhead. Sign-in validates `ADMIN_PASSWORD` and issues a signed HTTP-only session cookie using `AUTH_SECRET`.
- **Redis-backed brute-force protection**: Rate-limits failed login attempts per client IP (maximum 5 failed attempts per 15-minute window) and returns standard `Retry-After` headers.
- **Full link CRUD**: Stores `id`, title, destination URL, unique custom short slug, category (`Project`, `Hosting`, `Database`, `Panel`, `Docs`, `Other`), multi-tags, short note, favorite pin status, total click count, last accessed timestamp, and last HTTP status check result.
- **Atomic slug reservation**: Prevents shortlink collisions using `SET ... NX` in Upstash Redis during creation and slug updates.
- **Personal shortlink redirector (`/go/[slug]`)**: Redirects visitors via HTTP `307 Temporary Redirect` (`Cache-Control: no-store`), increments total clicks, and updates `lastAccessedAt`. Unknown slugs render a clean dark `404` page.
- **Command Palette (`Ctrl+K` / `Cmd+K`)**: Instant search across titles, URLs, slugs, categories, notes, and tags with full keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`), plus quick actions for creating a link (`Alt+N`) and running a bulk ping.
- **One-click copy with toast feedback**: Separate copy buttons for the `/go/[slug]` shortlink and original URL, paired with inline checkmark feedback and accessible `aria-live="polite"` toast notifications.
- **Promo Snippets library on a tabbed dashboard**: A second dashboard tab keeps daily promotional text variations beside the link directory, stored in the isolated `linkedme:snippets` Redis namespace with a short title, category tag (`ArkPrem`, `Restock`, `Morning`, `Night`, `General`), multi-line body, total copy count, and last copied timestamp.
- **WHMCS-style Invoices (Archie Solutions)**: A third dashboard tab provides full invoice management, a split-screen editor with live white A4 preview, auto-incrementing invoice numbers, saved clients, saved payment/bank accounts in Settings, optional `Bank Account` block & status ribbon toggle, dynamic line items (`Description | Qty | Unit Price | Total`) and transactions (with destination account details), one-click Mark as Paid, client-side vector PDF export (`pdf-lib`), A4 `@media print` stylesheet, and JSON export under isolated `linkedme:invoice*` Redis keys.
- **Snippet CRUD, Bulk Add, and rotation helpers**: Create, edit, and delete snippets individually, or paste many variations at once separated by a line holding `---` and let Bulk Add split them into separate records (duplicate text is skipped automatically). Each card shows a title, category badge, tidy preview with an expandable full text, a chalk copy-recency chip that flags text copied within the last 30 minutes, and a one-click Copy button. **Copy Next** always copies the variation with the oldest copy timestamp from the active filter, and keyword plus category tag filters narrow the list.
- **Server-side HTTP Ping & Uptime Checker**: Checks URLs individually or in bulk (bounded concurrency of 6 parallel checks, automatic `HEAD` to `GET` fallback on `405`/`501`, 8-second timeout, and SSRF protection). Reports `Online` (< 800ms), `Slow` (>= 800ms), or `Down` alongside HTTP status codes and millisecond latency.
- **Multi-dimensional filtering & sorting**: Filter by category, pinned status, uptime status (`Online`, `Slow`, `Down`, `Unchecked`), dynamic tags, and keyword search; sort ascending or descending by last updated, created date, total clicks, last accessed time, or title.
- **JSON Backup & Restore**: Export all links with telemetry metadata to `linkedme-backup-YYYY-MM-DD.json`, and restore via file upload or raw JSON paste in **Merge** or **Replace All** mode.
- **Permanent monochrome dark UI**: No light-mode toggle. Verified against WCAG AA contrast ratios (5.9:1 to 18.1:1 for text, >= 3.18:1 for interactive borders) and minimum 44x44px touch targets on mobile.

---

## 3. System Architecture & Tech Stack

### Core Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| Framework | Next.js 15 (App Router) | Server Components, Route Handlers, and Edge Middleware |
| Language | TypeScript 5 (`strict: true`) | End-to-end type safety across Redis models, API routes, and UI |
| Styling | Tailwind CSS v4 + CSS Variables | Responsive monochrome dark design tokens with zero CSS-in-JS runtime |
| Typography | `IBM Plex Sans` & `IBM Plex Mono` | Legible compact UI labels and aligned tabular URLs/latencies |
| Cloud Database | Upstash Redis (`@upstash/redis`) | Primary HTTP REST key-value store for Serverless and Edge |
| Session Crypto | Web Crypto API (`crypto.subtle`) | HMAC-SHA256 cookie signing and constant-time password comparison |
| Hosting | Vercel | Zero-config serverless deployment with Vercel Storage integration |

### Request Flow

```mermaid
flowchart TD
    Client["Owner Browser / Shortlink Visitor"] --> MW["Next.js Edge Middleware (src/middleware.ts)"]
    MW -->|"/go/[slug] (Public)"| GoRoute["GET /go/[slug] Route Handler"]
    MW -->|"/api/auth/* (Public)"| AuthRoute["POST /api/auth/login & logout"]
    MW -->|"Valid Session Cookie"| AppShell["SSR HomePage (src/app/page.tsx) & Protected API"]
    MW -->|"Missing / Invalid Cookie"| Reject["Redirect /login or HTTP 401 JSON"]

    GoRoute -->|"GET slug -> increment clicks -> 307 Redirect"| Redis[("Upstash Redis REST")]
    AuthRoute -->|"Check & Record IP Rate Limit"| Redis
    AppShell -->|"SMEMBERS + MGET / SET NX / DEL"| Redis
    AppShell -->|"POST /api/ping"| PingEngine["Server-Side Uptime Checker + SSRF Guard"]
    PingEngine -->|"HEAD/GET (8s Timeout)"| ExternalTarget["External Project Endpoint"]
    PingEngine -->|"Persist lastCheck"| Redis
```

---

## 4. Upstash Redis Key Design

All keys live under the `linkedme:` namespace so data stays isolated if an Upstash instance is shared across projects and can be fetched in minimal round-trips.

| Redis Key Pattern | Data Type | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `linkedme:links:ids` | `SET` | Persistent | Set of all active link UUIDs for batch loading via `SMEMBERS` followed by a single `MGET`. |
| `linkedme:link:{id}` | `STRING` (JSON) | Persistent | Full JSON document (`LinkItem`) for one bookmark record. |
| `linkedme:slug:{slug}` | `STRING` | Persistent | Unique lowercase `slug` -> `{id}` index with `O(1)` lookup. Reserved atomically via `NX`. |
| `linkedme:ratelimit:login:{ip}` | `STRING` (Integer) | `900` seconds | Failed login counter per client IP. Expires automatically after 15 minutes or clears immediately on successful login. |
| `linkedme:snippets:ids` | `SET` | Persistent | Set of all promo snippet UUIDs, loaded with `SMEMBERS` followed by one `MGET`. Kept separate from the link index. |
| `linkedme:snippets:item:{id}` | `STRING` (JSON) | Persistent | Full JSON document (`SnippetItem`) for one promo snippet, including its copy counter and last copied timestamp. |
| `linkedme:invoices:ids` | `SET` | Persistent | Set of all invoice UUIDs for batch loading via `SMEMBERS` and `MGET`. |
| `linkedme:invoices:item:{id}` | `STRING` (JSON) | Persistent | Full JSON document (`InvoiceItem`) with line items, transactions, and computed totals/status. |
| `linkedme:invoice_settings` | `STRING` (JSON) | Persistent | Issuer profile (`Archie Solutions`), subtitle/domain, currency format, and starting invoice number. |
| `linkedme:invoice_clients:ids` | `SET` | Persistent | Set of saved client UUIDs. |
| `linkedme:invoice_clients:item:{id}` | `STRING` (JSON) | Persistent | Reusable client name and multi-line address (`InvoiceClient`). |
| `linkedme:invoice_counter` | `STRING` (Integer) | Persistent | Atomic auto-increment counter for generated invoice numbers. |

### Example `linkedme:link:{id}` Document

```json
{
  "id": "9f8c2b34-61f0-4a8e-9b3a-1e72c8b09d12",
  "title": "Production API Gateway",
  "url": "https://api.example.dev/health",
  "slug": "api-prod",
  "category": "Project",
  "tags": ["nextjs", "production", "primary"],
  "note": "Primary healthcheck endpoint for the Southeast Asia cluster",
  "pinned": true,
  "clicks": 42,
  "lastAccessedAt": "2026-11-27T08:15:30.000Z",
  "lastCheck": {
    "state": "online",
    "statusCode": 200,
    "latencyMs": 118,
    "checkedAt": "2026-11-27T08:20:00.000Z"
  },
  "createdAt": "2026-11-20T04:00:00.000Z",
  "updatedAt": "2026-11-27T08:15:30.000Z"
}
```

### Index Consistency

- **Creating a link (`createLink`)**: Runs `SET linkedme:slug:{slug} {id} NX` first. If it returns `null`, the slug is already taken and the API returns HTTP `409 Conflict` without overwriting existing records.
- **Updating a slug (`updateLink`)**: Atomically reserves the new slug with `SET ... NX`, writes the updated `linkedme:link:{id}` record, then deletes `linkedme:slug:{oldSlug}`.
- **Deleting a link (`deleteLink`)**: Deletes `linkedme:link:{id}` and `linkedme:slug:{slug}` alongside `SREM linkedme:links:ids {id}`.
- **Snippet writes stay in their own namespace**: `createSnippet`, `createSnippetsBatch`, `updateSnippet`, and `deleteSnippet` only touch `linkedme:snippets:*` keys, so adding the snippets tab never rewrites an existing link or slug record. Copy tracking (`recordSnippetCopy`) updates `copyCount` and `lastCopiedAt` without changing `updatedAt`, keeping edit recency separate from usage recency.

### Example `linkedme:snippets:item:{id}` Document

```json
{
  "id": "4b0f6a2e-93c1-4d5f-8a77-2f1d9c6be410",
  "title": "ArkPrem invite, second wave",
  "content": "ArkPrem slot malam ini dibuka lagi.\nKirim format lengkap, kuota 20 slot.",
  "category": "ArkPrem",
  "copyCount": 12,
  "lastCopiedAt": "2026-12-03T15:02:42.424Z",
  "createdAt": "2026-11-28T09:10:00.000Z",
  "updatedAt": "2026-12-01T11:45:00.000Z"
}
```

---

## 5. Cookie Authentication, Rate Limiting, & SSRF Protection

### 1. Constant-Time Password Verification

Both the submitted password and `ADMIN_PASSWORD` are hashed with `SHA-256` via the Web Crypto API to produce fixed 32-byte digests, then compared byte-by-byte using bitwise XOR (`diff |= a[i] ^ b[i]`). This prevents timing side-channel leaks, including password length leakage.

### 2. Signed HTTP-Only Session Cookie

Upon successful verification, the server issues a token formatted as:

```text
owner.<issuedAtUnix>.<expiresAtUnix>.<hmacSha256Hex>
```

The payload is signed using `HMAC-SHA256` with `AUTH_SECRET`. Cookie attributes:

- `HttpOnly`: Prevents client-side JavaScript (`document.cookie`) from reading the token, mitigating XSS session theft.
- `SameSite=Lax`: Protects state-changing requests against cross-site cookie attachment.
- `Secure`: Enabled automatically when `NODE_ENV=production` so cookies travel exclusively over HTTPS.
- `Path=/` & `Max-Age=604800` (7 days): Verified cryptographically in `src/middleware.ts`, Server Components, and all protected API handlers (`requireApiAuth`).

### 3. Redis-Backed Login Rate Limiter

Every login attempt checks `linkedme:ratelimit:login:{ip}`. Once failed attempts reach 5 within a 15-minute window (`900` seconds), `/api/auth/login` immediately returns HTTP `429 Too Many Requests` with a `Retry-After` header before password verification runs. A successful login clears the IP counter (`DEL`).

### 4. SSRF Protection on the Uptime Checker

Because `/api/ping` issues outbound HTTP requests from the server, `isSafePingTarget` in `src/lib/validation.ts` inspects the initial URL and every redirect `Location` target (up to 4 hops) to block:

- Loopback and local hosts (`localhost`, `127.0.0.0/8`, `::1`, `0.0.0.0`, `.local`, `.internal`)
- RFC 1918 private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) and Carrier-Grade NAT (`100.64.0.0/10`)
- Link-local cloud metadata addresses (`169.254.0.0/16` and `fe80::/10`)

---

## 6. Directory Structure

```text
LinkedMe/
├── AGENTS.md                        # Permanent repository rules and engineering standards
├── DESIGN.md                        # Monochrome dark design tokens and contrast specs
├── .env.example                     # Environment variable template
├── next.config.ts                   # Next.js configuration
├── package.json                     # Dependencies and npm scripts
├── postcss.config.mjs               # Tailwind CSS v4 PostCSS config
├── tsconfig.json                    # Strict TypeScript config
├── scripts/
│   └── self-check.mjs               # Automated checks for HMAC, SSRF, category normalization, and text hygiene
└── src/
    ├── middleware.ts                # Edge session gatekeeper for pages and API routes
    ├── app/
    │   ├── globals.css              # Dark theme variables, pointer affordances, focus styles
    │   ├── icon.svg                 # Monochrome vector app icon
    │   ├── layout.tsx               # Root HTML layout (lang="en") and IBM Plex font loading
    │   ├── page.tsx                 # Protected SSR home page loading initial links and snippets
    │   ├── login/
    │   │   └── page.tsx             # Single-owner login page
    │   ├── go/
    │   │   └── [slug]/
    │   │       └── route.ts         # Public shortlink redirector (/go/[slug]) + click tracker
    │   └── api/
    │       ├── auth/
    │       │   ├── login/route.ts   # Password verification, Redis rate limit, cookie issuance
    │       │   └── logout/route.ts  # Session cookie clearing
    │       ├── links/
    │       │   ├── route.ts         # GET all links & POST create link
    │       │   └── [id]/route.ts    # PATCH update/pin & DELETE link
    │       ├── snippets/
    │       │   ├── route.ts         # GET snippet list & POST create snippet
    │       │   ├── bulk/route.ts    # POST bulk add: blocks split by a --- line
    │       │   └── [id]/
    │       │       ├── route.ts     # PATCH update & DELETE snippet
    │       │       └── copy/route.ts # POST record copy count and timestamp
    │       ├── ping/
    │       │   └── route.ts         # POST single or bulk HTTP uptime checks
    │       └── backup/
    │           └── route.ts         # GET JSON export & POST JSON import/restore
    ├── components/
    │   ├── BackupModal.tsx          # JSON export and import dialog (Merge / Replace All)
    │   ├── CommandPalette.tsx       # Ctrl+K / Cmd+K quick search with keyboard navigation
    │   ├── DashboardClient.tsx      # Main link directory, filters, sorting, and quick actions
    │   ├── Icons.tsx                # 1.5px geometric inline SVG icons
    │   ├── LinkFormModal.tsx        # Create and edit link modal dialog
    │   ├── SnippetBulkModal.tsx     # Paste many promo variations split by ---
    │   ├── SnippetFormModal.tsx     # Create and edit promo snippet dialog
    │   ├── SnippetsPanel.tsx        # Promo snippets tab: filters, cards, copy actions
    │   └── ToastRegion.tsx          # Accessible toast notification stack
    └── lib/
        ├── auth.ts                  # Web Crypto HMAC-SHA256 sessions and constant-time password check
        ├── ping.ts                  # Concurrent HTTP probe engine with stream cancellation
        ├── ratelimit.ts             # Upstash Redis login rate limiter
        ├── redis.ts                 # Atomic CRUD operations and Upstash Redis key helpers
        ├── snippets.ts              # Snippet CRUD and copy tracking in the linkedme:snippets namespace
        ├── types.ts                 # Shared TypeScript interfaces and category definitions
        └── validation.ts            # Input validation, slug/tag/category normalization, SSRF guard
```

---

## 7. Environment Variables

Copy `.env.example` to `.env.local` for local development, or configure these variables in your Vercel project settings:

| Variable | Required | Example Value | Description |
| :--- | :---: | :--- | :--- |
| `UPSTASH_REDIS_REST_URL` | Yes | `https://us1-merry-cat-12345.upstash.io` | Upstash Redis HTTPS REST endpoint. |
| `UPSTASH_REDIS_REST_TOKEN` | Yes | `AX05ASQg...` | Standard read-write Upstash Redis REST token. |
| `ADMIN_PASSWORD` | Yes | `StrongAdminPassword2026!` | Single-owner password used to sign in to the LinkedMe dashboard. |
| `AUTH_SECRET` | Yes | `9f4a8c1d7e2b6a0c5d8e3f1a4b7c9d2e6f0a1b3c5d7e9f1a` | Secret key (minimum 16 characters, recommended >= 32 random hex chars) for HMAC-SHA256 session signing. |
| `NEXT_PUBLIC_APP_URL` | Recommended | `https://links.yourdomain.dev` | Canonical base URL used when copying `/go/[slug]` shortlinks. Use `http://localhost:3000` locally. |

Generate a strong random `AUTH_SECRET` using Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 8. Local Setup Guide

1. **Clone the repository and enter the project directory**:

   ```bash
   git clone https://github.com/reykadiva/LinkedMe.git
   cd LinkedMe
   ```

2. **Install dependencies**:

   ```bash
   npm install
   ```

3. **Create your local environment file**:

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

4. **Populate `.env.local`**:
   Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from your Upstash Console, choose a strong `ADMIN_PASSWORD`, generate an `AUTH_SECRET`, and keep `NEXT_PUBLIC_APP_URL="http://localhost:3000"`.

5. **Run type checks and self-check tests**:

   ```bash
   npm run typecheck
   npm test
   ```

6. **Start the development server**:

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000` in your browser. You will be redirected to `/login` where you can sign in with `ADMIN_PASSWORD`.

---

## 9. Connecting Upstash Redis via Vercel Storage

Vercel integrates natively with Upstash so Redis credentials can be injected directly into your deployment environments:

1. Open the [Vercel Dashboard](https://vercel.com/dashboard) and select your **LinkedMe** project (or create one first).
2. Navigate to the **Storage** tab and click **Create Database** (or **Browse Marketplace**).
3. Select **Upstash** and choose **Upstash for Redis (Serverless Redis)**.
4. Pick a region close to your primary location (for example `ap-southeast-1` Singapore for Southeast Asia) to keep read/write latency low, then create the database.
5. Click **Connect Project**, choose **LinkedMe**, select **Production**, **Preview**, and **Development**, and save.
6. Check **Settings > Environment Variables** in Vercel to verify `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are present. If the marketplace integration created custom-prefixed names (such as `KV_REST_API_URL` / `KV_REST_API_TOKEN`), copy their values into `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
7. Pull the variables into your local environment at any time with the Vercel CLI:

   ```bash
   npx vercel env pull .env.local
   ```

---

## 10. Deploying to Vercel

1. Ensure your latest changes are pushed to the `main` branch of `https://github.com/reykadiva/LinkedMe`.
2. In the Vercel Dashboard, click **Add New... > Project** and import `reykadiva/LinkedMe`.
3. Keep the default Next.js build settings:
   - **Framework Preset**: `Next.js`
   - **Build Command**: `next build` (or `npm run build`)
   - **Output Directory**: `.next`
4. Add all five environment variables under **Environment Variables** for **Production**, **Preview**, and **Development**:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `ADMIN_PASSWORD`
   - `AUTH_SECRET`
   - `NEXT_PUBLIC_APP_URL` (set to your production domain without a trailing slash, e.g. `https://linkedme.vercel.app`)
5. Click **Deploy** and wait for the build to finish.
6. Once live, sign in at your domain, create a test link with slug `check`, and visit `https://<your-domain>/go/check` to confirm the `307` redirect and Redis click counter increment.

---

## 11. Roadmap

- **Scheduled uptime history via Vercel Cron**: Periodic automated checks that record uptime state transitions without manual triggers.
- **Expiring shortlinks & optional PIN protection**: Optional expiration timestamps (`expiresAt`) or quick access codes for temporary staging links shared externally.
- **Browser companion extension / bookmarklet**: Save the active browser tab directly to `/api/links` in one click.
- **Saved workspace views**: Persist combinations of category and tag filters as quick-switch tabs for larger link collections.
- **Privacy-preserving daily click aggregates**: Lightweight daily visit counters per shortlink in Redis hashes without storing visitor PII.
