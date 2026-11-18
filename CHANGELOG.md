# Changelog

## 0.3.0 — 2026-11-18
- Settings page: AI provider keys (encrypted, masked, real connection test), local Whisper, vision model, product name, upload limits, system status; account password change and "sign out other devices". Applies live without restart; admin-only (first account).
- Fix: an oversized file in a multipart batch failed the whole request with a bare 413; now reported per file.

## 0.2.0 — 2026-11-18
- Resumable chunked uploads for files > 32 MB (survive network errors and page reloads); shared `ingestFile` validation path.
- S3-compatible storage (`STORAGE=s3`): bucket storage with local processing cache, signed media/download URLs, multipart uploads, cache eviction.
- Team page: email-bound invite links, editor/viewer roles, role changes, removal, leaving; shared-project badge; workspace choice for new projects.
- Fix: invited editors' new projects were created in the inviter's workspace.
- Tests: resumable uploads, teams, S3 adapter, real process-kill crash recovery, opt-in 1.1 GB uploads, committed Playwright journey (incl. timeline drag/trim/split/undo).

## 0.1.0 — 2026-11-18
- Shared editing engine: frame-based timeline model, pure edit ops (add/move/trim/split/remove/snap/rescale), captions (segmentation, SRT/VTT).
- API: auth, workspaces, projects, versions, secure uploads, Postgres job queue, ffmpeg analysis, onset-correlation audio sync, rough cut, B-roll ranking, caption generation, QC, render/export with output validation.
- Web app: 12 editing stages + dashboard + new project, live preview player, multi-track timeline editor, inspector, jobs drawer.
- Fixes found during browser verification: sync lag aliasing beyond clip length; upload slowness (PGlite flush per commit, unbounded parallel uploads); CSS base rules overriding utilities; static assets after rebuild; phone-width overflow; misleading empty state while loading; approving an unreliable sync now asks for confirmation.
