# Cutroom (working name)

AI-assisted video editing: upload footage + clean audio + B-roll, then sync, cut, caption, add graphics, mix, check and export a real MP4 — every AI/rule decision inspectable and editable. Brand name is configurable (`BRAND_NAME`).

## Run locally

Requirements: Node 22+, ffmpeg/ffprobe 6+ on PATH (or `FFMPEG_PATH`/`FFPROBE_PATH`).

```bash
npm install
npm run build          # builds the web app into apps/web/dist
npm start              # API + inline worker + built UI on http://127.0.0.1:8787
# or, for development with hot reload:
npm run dev            # API on :8787, Vite on :5173 (proxies /api)
```

With no `DATABASE_URL`, an embedded Postgres (PGlite) is created under `./data`. First start takes ~1 minute while it initialises.

## Verify

```bash
npm test               # unit + real-media integration + crash recovery (needs ffmpeg)
npm run e2e            # Playwright browser journey (uses installed Edge; E2E_CHANNEL=chromium to change)
npm run test:large     # opt-in 1.1 GB upload test
npm run typecheck
```

## Docs

| File | What it covers |
|---|---|
| [AGENTS.md](AGENTS.md) | Context for future agent sessions (Claude Code / ChatGPT) |
| [PROJECT.md](PROJECT.md) | Scope and feature status |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture, data model, decisions |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Phases, status, what's left |
| [SECURITY.md](SECURITY.md) | Threat model and controls |
| [TESTING.md](TESTING.md) | Test strategy and latest results |
| [CHANGELOG.md](CHANGELOG.md) | Changes |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Environment variables, production setup |
