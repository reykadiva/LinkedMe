# LinkedMe Design System

## Identity & Dials

- Product: LinkedMe, personal link hub, shortlink router (`/go/[slug]`), and project bookmark manager for daily single-owner developer workflows.
- Theme policy: Permanent dark mode (`color-scheme: dark`) with no theme toggle, engineered for low glare across multi-hour terminal and browser sessions.
- Dial: `ENERGY 1 / RHYTHM 2 / MOTION 1`
- Identity motif: Slash-route prefix (`/go/`) and tabular monospace metadata paired with crisp 1px monochrome hairlines (`#2A2A32`) and high-contrast interactive borders (`#636370`).

## One-Line Decisions (R-31)

- **Why this palette**: Pure carbon neutrals (`#09090B`, `#111115`, `#18181E`) with a single stark chalk primary action (`#F4F4F6` fill, `#09090B` ink) eliminate decorative color noise so semantic HTTP status badges (`Online`, `Slow`, `Down`) stand out immediately.
- **Why permanent dark mode**: Developer bookmark hubs sit beside dark IDEs, SSH terminals, and cloud consoles all day, making permanent dark mode an ergonomic product choice rather than decoration.
- **Why this typography**: `IBM Plex Sans` separates `I`, `l`, and `1` clearly in compact UI labels, while `IBM Plex Mono` keeps URLs, `/go/[slug]` paths, HTTP codes, and millisecond latencies scannable in aligned columns.
- **Why this layout**: The workspace centers on one primary task (finding, launching, copying, or pinging a project link in under two seconds), pairing a compact command bar and category/tag filter strip with a responsive link directory instead of template stat cards or fake charts.
- **Why this spacing**: Tight internal row/card padding (`14px` to `18px`) with distinct structural section gaps (`24px` mobile, `32px` desktop) maximizes visible links above the fold while preserving 44x44px touch targets.
- **Why cards and rows**: Each bookmark groups five distinct operational controls (launch URL, copy original URL, copy `/go/[slug]`, single ping check, pin/edit/delete) plus status telemetry that require bounded containers across 1-column mobile, 2-column tablet, and 3-column desktop widths.
- **Why these icons**: Sixteen bespoke 1.5px inline SVG glyphs (search, plus, pin, copy, check, external arrow, pulse check, edit, trash, download, upload, lock, close, logout, stacked layers, next arrow) map 1:1 to real actions with zero decorative sparkles or stock icon bloat.
- **Why the Links and Snippets tabs**: Both surfaces answer the same daily question (which text or link do I reuse right now), so they share one header, one tab strip, and one footer instead of a second page; the active tab is marked by a 2px chalk underline on the header hairline, matching the /go prefix motif without adding a second navigation layer.
- **Why the copy-recency chip**: A chip inverted to chalk (`#F4F4F6` fill, `#09090B` ink) marks a snippet copied in the last 30 minutes, giving one glanceable "already sent today" signal without introducing a new hue to the monochrome palette.
- **Why the Copy Next button carries the next arrow glyph**: The arrow reads as rotation order (oldest copy timestamp first), so the fastest action in the tab explains itself before it is pressed.
- **Why the Invoices tab uses a subtle amber accent and white A4 preview**: The `#F2AC34` dot/underline ties the Invoices tab and header badge to the Archie Solutions emblem without breaking the permanent dark dashboard chrome, while the `#FFFFFF` A4 preview sheet gives an exact WYSIWYG match for print and vector PDF output.

## Verified Contrast Tokens (WCAG AA)

- Canvas `#09090B` + Primary Ink `#F4F4F6`: > 17:1
- Surface `#111115` + Secondary Ink `#BDBDC7`: > 9.5:1
- Input `#18181E` + Muted Ink `#9494A1`: > 5.4:1
- Surface `#111115` + Interactive Control Border `#636370`: > 3.1:1
- Focus Ring `#F4F4F6` against `#09090B` / `#111115`: > 16:1
- Status Badges:
  - Online: `#86EFAC` text on `#0B2416` surface with `#22C55E` border (paired with `Online` label + status code)
  - Slow: `#FDE047` text on `#261E07` surface with `#EAB308` border (paired with `Slow` label + latency)
  - Down: `#FCA5A5` text on `#2A0E11` surface with `#EF4444` border (paired with `Down` label + error/code)
