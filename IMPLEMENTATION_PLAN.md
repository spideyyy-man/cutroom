# Implementation plan & progress

Status values: NOT STARTED · IN PROGRESS · BLOCKED · VERIFIED · COMPLETE. Last updated 2026-11-18.

| # | Phase | Status | Evidence / remaining |
|---|---|---|---|
| 0 | Repo audit & plan | COMPLETE | `EDIT/` was empty; stack chosen (ARCHITECTURE.md). Central `Agents.md` protocol did not exist — see AGENTS.md |
| 1 | Foundation | VERIFIED | monorepo, config, Postgres/PGlite, migrations, logging, error handler, vitest |
| 2 | Design system & shell | VERIFIED | tokens, 12-stage navigator, panels, dialogs, toasts, jobs drawer; e2e overflow sweep at 390 px |
| 3 | Auth, projects, teams | VERIFIED | sessions, CSRF, isolation; dashboard CRUD, soft delete/restore, versions; invites/roles/removal (team.test + e2e) |
| 4 | Media library & upload | VERIFIED | content validation, dedupe, thumbnails, proxies, waveforms; resumable uploads (uploads.test, 1.1 GB test); local + S3 storage (s3.test) |
| 5 | Media analysis | VERIFIED (STT/vision BLOCKED) | ffmpeg analysis on real media; transcription & vision need credentials |
| 6 | Audio sync | VERIFIED | +750 ms recovered in API test and e2e; aliasing regression test |
| 7 | Rough cut | VERIFIED | API test + e2e |
| 8 | B-roll | VERIFIED (partial scope) | keyword ranking + apply; LLM re-rank/stock search not implemented |
| 9 | Captions & graphics | VERIFIED | captions follow cuts; lower third pixel-verified in render |
| 10 | Sound design | IN PROGRESS | mixer/ducking/EQ/denoise rendered; no automated ducking-level measurement yet |
| 11 | Timeline | VERIFIED | drag, trim, split, undo verified by Playwright against saved server revisions |
| 12 | Render engine | VERIFIED | export validated (decode/duration/resolution/audio/black) |
| 13 | QC & export | VERIFIED | e2e export + download + ffprobe |
| 14 | Integration / security / regression | VERIFIED | unit, real-media integration, security, uploads, teams, S3, real process-kill crash recovery, 1.1 GB uploads, committed Playwright journey |
| 15 | Deployment | BLOCKED | needs owner's host choice + Postgres + storage credentials (DEPLOYMENT.md) |

## Next tasks
1. Verify `STORAGE=s3` against a real bucket (R2/S3/MinIO) once credentials exist.
2. Ducking level test (measure music gain under dialogue in a render).
3. Email delivery for invites (needs a mail provider) and password reset.
4. Container image with ffmpeg; deploy once a host is chosen.
5. Optional: LLM re-ranking for B-roll and edit suggestions; cross-dissolve transitions; viewer-aware UI (hide edit controls for viewers — the server already blocks them).
