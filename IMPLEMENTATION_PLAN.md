# Implementation plan & progress

Status values: NOT STARTED · IN PROGRESS · BLOCKED · VERIFIED · COMPLETE. Last updated 2026-11-18.

| # | Phase | Status | Evidence / remaining |
|---|---|---|---|
| 0 | Repo audit & plan | COMPLETE | `EDIT/` was empty; stack chosen (ARCHITECTURE.md). Central `Agents.md` protocol did not exist — see AGENTS.md |
| 1 | Foundation | VERIFIED | monorepo, config, Postgres/PGlite, migrations, logging, error handler, vitest |
| 2 | Design system & shell | VERIFIED | tokens in `styles.css`, 12-stage navigator, panels, dialogs, toasts, jobs drawer; checked at 390/1440 px |
| 3 | Auth & projects | VERIFIED | register/login/logout, sessions, CSRF, isolation test, dashboard CRUD, soft delete/restore, duplicate, versions |
| 4 | Media library & upload | VERIFIED | content-based validation, dedupe, thumbnails, proxies, waveforms, Range streaming; browser upload tested |
| 5 | Media analysis | VERIFIED (STT/vision BLOCKED) | ffmpeg scenes/silence/black/freeze/loudness on real media; transcription & vision need credentials |
| 6 | Audio sync | VERIFIED | recovers +750 ms on test media (API test ±20 ms, browser 100 % confidence); aliasing bug found in-browser and fixed with regression test |
| 7 | Rough cut | VERIFIED | proposals, accept/reject, apply with clean audio; browser + integration test |
| 8 | B-roll | VERIFIED (partial scope) | keyword ranking + apply; integration test. LLM re-rank/stock search not implemented |
| 9 | Captions & graphics | VERIFIED | captions follow cuts; SRT/VTT round-trip; lower third pixel-verified in rendered output |
| 10 | Sound design | IN PROGRESS | mixer/ducking/EQ/denoise/fades implemented and rendered; no dedicated automated test of ducking level yet |
| 11 | Timeline | VERIFIED | split/undo/redo/autosave verified in browser against server revisions; drag/trim implemented, not yet covered by an automated e2e test |
| 12 | Render engine | VERIFIED | timeline → ffmpeg graph + ASS; export validated (decode/duration/resolution/audio/black) |
| 13 | QC & export | VERIFIED | pre-export checks block errors; 1080p export + download from the UI |
| 14 | Integration / security / regression | IN PROGRESS | unit + real-media integration + security tests pass; Playwright e2e is manual (MCP) — needs a committed `e2e/` spec; large-upload (>1 GB) and kill-worker recovery not yet tested |
| 15 | Deployment | BLOCKED | needs owner's host choice + Postgres + storage credentials (DEPLOYMENT.md) |

## Next tasks (in order)
1. Commit a Playwright spec (`e2e/journey.spec.ts`) reproducing the browser journey verified manually.
2. Tests: worker crash recovery (kill during render → requeue), 1 GB upload, ducking level check, drag/trim e2e.
3. Resumable uploads (tus or chunked PUT) for multi-GB files.
4. S3 storage adapter + signed URLs; container image with ffmpeg; deploy once a host is chosen.
5. Optional: LLM re-ranking for B-roll and edit suggestions behind the provider interface; cross-dissolve transitions.
