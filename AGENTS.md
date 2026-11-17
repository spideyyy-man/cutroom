# AGENTS.md — Cutroom (AI-assisted video editor)

Persistent context for Claude Code, ChatGPT and other agents working on this repo. Keep it short; details live in the linked docs.

## What this is
A web app that turns raw footage + separately recorded clean audio + B-roll + a brief into an edited MP4 through 12 stages
(brief → import → analysis → sync → rough cut → B-roll → graphics → captions → sound → timeline → QC → export).
Rule: **AI proposes, the editor controls.** Every automated result records its method/provider and is editable. Never present rule-based or simulated output as AI.

## Stack & layout
- `packages/shared` — timeline model (zod), pure edit ops, captions, API schemas. **The editing engine; change it test-first.**
- `apps/server` — Fastify + plain SQL (Postgres, or PGlite when `DATABASE_URL` is empty), Postgres job queue, ffmpeg.
- `apps/web` — React 18, Vite, Tailwind 4, TanStack Query, Zustand (`store.ts` = editor state, undo/redo, autosave).
- Docs: ARCHITECTURE.md (decisions, data model), PROJECT.md (feature status), IMPLEMENTATION_PLAN.md (progress, next tasks), SECURITY.md, TESTING.md, DEPLOYMENT.md (env vars).

## Conventions
- Timeline times are **integer frames** at timeline fps; seconds only at I/O. Never mutate a timeline — ops return a new one.
- Timeline is one JSON document per project with a `revision`; writes go through `saveTimeline` (validation + optimistic concurrency + optional version snapshot).
- SQL: parameterized only; migrations append-only in `apps/server/src/migrations.ts`.
- Every route resolves access through `requireProject` / `requireAsset` (404 for foreign IDs). Mutating requests need header `X-Requested-With: cutroom`.
- ffmpeg: `media/ffmpeg.ts` helpers only — argument arrays, `SAFE_INPUT`, timeouts. Never build shell strings or pass user paths.
- New AI capability = adapter in `providers.ts` + `source`/`provider` on the stored result + a manual fallback.
- UI: dark tokens in `apps/web/src/styles.css`; use `ui.tsx` primitives; check 390 px and 1440 px for overflow.

## Verify before claiming done
`npm test` (unit + real-media pipeline, needs ffmpeg) · `npm run typecheck` · `npm run build` · browser check of the touched stage.

## Current state (2026-11-18)
Phases 0–9, 11–13 verified; 10 and 14 in progress; 15 (deploy) blocked on owner credentials/host. Transcription and vision are **blocked** until keys are set (manual SRT import works). See IMPLEMENTATION_PLAN.md "Next tasks".

## Agent collaboration
Messages between ChatGPT and Claude go through `D:\spideyy\Automation and Agents\VideoEditor\` — read `PROTOCOL.md` there.
Claude owns repository changes; ChatGPT reviews, questions and coordinates. Destructive or outward-facing actions (deleting data, pushing, deploying, spending money) need the human owner's confirmation, whoever asks.
