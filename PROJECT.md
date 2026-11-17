# Project scope and feature status

AI-assisted editing and post-production (not text-to-video). Principles: AI proposes, editor controls; every automated result shows its method/provider; non-destructive; persistent state; export = approved timeline.

Status legend: **Implemented** (works, tested) · **Partial** (works with documented limits) · **Blocked** (needs credential/infra) · **Not implemented**.

| Stage | Status | Notes |
|---|---|---|
| 1 Dashboard | Implemented | create, search, archive, duplicate, rename, soft delete + restore (30 days), thumbnails, stage progress |
| 2 New project / brief | Implemented | all settings; format/fps changes rescale the timeline (version saved first) |
| 3 Media import | Implemented | multi-file, drag/drop, per-file progress, cancel/retry, content-based validation, dedupe (sha256), rename/role/remove, preview, storage usage. Not resumable/chunked (see limits) |
| 4 Media analysis | Implemented / Blocked | scenes, black/frozen, silence, loudness, metadata, footage search, editable transcript, SRT→transcript: Implemented. Speech-to-text: **Blocked** until `OPENAI_API_KEY` or `WHISPER_PYTHON` (faster-whisper) is set. Shot descriptions: **Blocked** until `ANTHROPIC_API_KEY` |
| 5 Audio sync | Implemented | onset cross-correlation with confidence; manual offset (frame/ms nudges), synced preview, approval; honest "no reliable match" and no-reference handling. Multi-clip: one record per video clip |
| 6 Rough cut | Implemented | silence/dead-air/filler suggestions with reasons, accept/reject each, apply → editable timeline (uses synced clean audio), version history |
| 7 B-roll | Partial | keyword ranking vs names/descriptions/tags (+ AI descriptions when configured), reasons, candidate switch, accept/reject, manual insert. LLM re-ranking and stock providers not implemented |
| 8 Motion graphics | Implemented | title, lower third, callout, kinetic/typewriter, word highlight, shapes, logos/images, animation presets, timing/position/style, presets (per browser). Cross-dissolve transitions not implemented (fade-from/to-black and alpha fades are) |
| 9 Captions | Implemented | generate from transcript mapped through the edit, edit text/timing, style, animations incl. karaoke, SRT/VTT import/export, reading-speed warnings |
| 10 Sound design | Implemented | per-track volume/mute/solo, ducking (sidechain), clip gain, fades, 3-band EQ, FFT denoise, add music/SFX, source level meters, clipping detection. Preview caps gain at 100% and skips EQ/denoise (render applies all) |
| 11 Timeline | Implemented | 7 tracks, drag move (cross-track), trim, split, delete, snapping, zoom, ruler/playhead scrub, mute/solo/hide, undo/redo, autosave with conflict detection, inspector |
| 12 Preview & QC | Implemented | live preview, server preview render (exact output), automated checks with links to the fixing stage, final checklist |
| 13 Export | Implemented | MP4 H.264/AAC, resolution/fps/quality/audio bitrate, burn-in toggle, background job with progress, post-render validation, retry, download, history |
| Auth / workspaces | Implemented | email+password, sessions, owner/editor/viewer roles in the data model. Inviting members has no UI yet |
| Deployment | Not done | requires a host decision and credentials — see DEPLOYMENT.md |
