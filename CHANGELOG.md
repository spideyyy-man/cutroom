# Changelog

## 0.1.0 — 2026-11-18
- Shared editing engine: frame-based timeline model, pure edit ops (add/move/trim/split/remove/snap/rescale), captions (segmentation, SRT/VTT).
- API: auth, workspaces, projects, versions, secure uploads, Postgres job queue, ffmpeg analysis, onset-correlation audio sync, rough cut, B-roll ranking, caption generation, QC, render/export with output validation.
- Web app: 12 editing stages + dashboard + new project, live preview player, multi-track timeline editor, inspector, jobs drawer.
- Fixes found during browser verification: sync lag aliasing beyond clip length; upload slowness (PGlite flush per commit, unbounded parallel uploads); CSS base rules overriding utilities; static assets after rebuild; phone-width overflow; misleading empty state while loading; approving an unreliable sync now asks for confirmation.
