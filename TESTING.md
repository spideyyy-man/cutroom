# Testing

## Strategy
- **Unit** (`packages/shared/src/engine.test.ts`, `apps/server/test/{editing,correlate}.test.ts`): frame/timecode math, edit ops (split/trim/move/snap/rescale, immutability), caption segmentation and SRT/VTT round-trip, rough-cut proposals and sequence building with sync offsets, caption mapping through cuts, B-roll ranking, FFT and sync alignment (positive/negative/zero offsets, no aliasing with wide windows, rejection of unrelated audio).
- **Integration on real media** (`apps/server/test/pipeline.test.ts`, fixtures generated with ffmpeg in `test/fixtures.ts`): register → project → upload 6 files (one fake rejected, duplicate detected) → probe/analysis jobs → transcription fails honestly without a provider → sync recovers the known +750 ms offset (±20 ms) → SRT transcript → rough cut with clean audio → captions follow the cut → B-roll ranked by description → graphics + logo via timeline API (409 on stale revision) → QC → export → ffprobe of the downloaded file (h264/aac, duration, 1280×720) and a pixel check that the lower third is drawn.
- **Security**: auth required, CSRF header, cross-origin rejection, cross-user project isolation (404), validation, storage path traversal.
- **Browser (Playwright MCP, manual run)**: register, create project, upload 6 files, analysis view, auto-sync (+750 ms, 100 %), approve, rough cut, timeline split/undo/redo with server revision checks, add lower third, 1080p export with all post-render checks green, download; horizontal-overflow sweep of all 14 pages at 390 px and 1440 px.

## Latest results — 2026-11-18
```
✓ packages/shared/src/engine.test.ts (14)
✓ apps/server/test/editing.test.ts (6)
✓ apps/server/test/correlate.test.ts (6)
✓ apps/server/test/pipeline.test.ts (2)   real media, ~19 s
Tests 28 passed (28)
tsc (shared, server, web): 0 errors · vite build: ok
```
Browser sweep: no horizontal overflow on any page at 390 px or 1440 px. Screenshots in `test-results/screens/` (gitignored).

## Defects found by browser testing (all fixed)
1. Sync aliasing when the search window exceeded clip length (reported −32018 ms instead of +750 ms) → lag range clamped; regression test added.
2. Uploads ~120 s each under parallel load → PGlite relaxed durability (dev DB) + real 2-at-a-time client queue (0.6 s small file).
3. Base CSS overrode Tailwind utilities on buttons/inputs → moved to `@layer base`.
4. New bundles served as HTML after rebuild → static wildcard serving; `/assets/*` 404s instead of SPA fallback.
5. Phone-width page overflow from an absolutely positioned sr-only label → positioned scroll container.
6. Empty state shown while loading (Sync); compact player broke aspect ratio; approving an unreliable sync had no warning.

## Not yet covered
Committed Playwright spec (journey is verified manually only), drag/trim e2e, worker crash/requeue, >1 GB uploads, ducking level measurement, transcription/vision providers (no credentials).
