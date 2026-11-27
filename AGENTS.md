# LinkedMe Workspace Rules

## 1. Permanent Git Auto-Commit & Auto-Push Policy

Every time a feature addition, bug fix, refactor, or documentation update in this repository is completed and verified:

1. Run verification checks (`npm run typecheck`, `npm test`, and `npm run build`) and ensure zero errors.
2. Stage all relevant changes with `git add`.
3. Commit immediately using a clear Conventional Commits message (`feat: ...`, `fix: ...`, `refactor: ...`, `docs: ...`, `chore: ...`).
4. Push automatically to `https://github.com/reykadiva/LinkedMe` (`git push origin main`) without waiting for the user to ask.

## 2. Design & Engineering Discipline

1. Read `DESIGN.md` before changing any UI component or stylesheet. Keep permanent monochrome dark mode (`color-scheme: dark`) with zero light-mode toggle.
2. Enforce `antislop` rules across UI, copywriting, accessibility, mobile layout, and code comments:
   - Never use the em dash character in UI copy, code strings, or markdown documentation.
   - Maintain WCAG AA contrast (4.5:1 text, 3.0:1 interactive boundaries/focus indicators) and minimum 44x44px touch targets on mobile.
   - Every interactive control must perform a real action, expose `cursor: pointer`, support keyboard navigation (`Tab`, `Enter`, `Escape`), and carry an explicit label or `aria-label`.
   - Maintain explicit empty, loading, and error states on every data view.
3. Enforce `ponytail` engineering discipline:
   - Prefer Web Platform APIs (Web Crypto HMAC, native `<dialog>`, Fetch `AbortSignal.timeout`) and standard library primitives over third-party dependencies.
   - Validate all external inputs at API and server boundaries.
