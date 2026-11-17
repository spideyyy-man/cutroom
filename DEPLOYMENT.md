# Deployment

**Status: not deployed.** Choosing a host and providing credentials is the owner's decision; nothing has been published.

## Requirements
- Node 22+, ffmpeg/ffprobe 6+ (with libass + libx264) on API and worker hosts.
- PostgreSQL 14+ (`DATABASE_URL`). PGlite is refused in production.
- Persistent disk shared by API and worker (local storage adapter), or an S3 adapter (not yet written).
- HTTPS termination in front of the API (cookies are `Secure` in production).

## Environment variables
| Name | Required | Default | Purpose |
|---|---|---|---|
| `NODE_ENV` | yes (prod) | development | `production` enables secure cookies, requires DATABASE_URL, trusts proxy |
| `DATABASE_URL` | prod | — | Postgres connection string |
| `PORT` / `HOST` | no | 8787 / 127.0.0.1 | listen address (`0.0.0.0` in containers) |
| `DATA_DIR` | no | ./data | storage, temp files (and PGlite in dev) |
| `BRAND_NAME` | no | Cutroom | product name shown in UI |
| `MAX_UPLOAD_MB`, `MAX_FILES_PER_UPLOAD`, `MAX_ASSETS_PER_PROJECT` | no | 4096, 20, 500 | upload limits |
| `SESSION_DAYS` | no | 14 | session lifetime |
| `COOKIE_SECURE` | no | on in prod | override cookie `Secure` |
| `INLINE_WORKER` | no | true | set `false` on API when running a separate worker |
| `WORKER_CONCURRENCY` | no | 2 | parallel jobs per worker |
| `JOB_TIMEOUT_MIN` | no | 60 | per-job hard timeout |
| `FFMPEG_PATH`, `FFPROBE_PATH`, `FFMPEG_THREADS` | no | ffmpeg, ffprobe, 0 | media tools |
| `OPENAI_API_KEY` | optional | — | enables Whisper transcription |
| `WHISPER_PYTHON`, `WHISPER_MODEL` | optional | —, base | local faster-whisper instead of OpenAI |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | optional | —, claude-sonnet-5-5 | enables shot descriptions |

## Processes
```bash
npm ci && npm run build
NODE_ENV=production INLINE_WORKER=false npm start                    # API + UI
NODE_ENV=production npm run worker -w @cutroom/server                 # 1..n workers
```
Migrations run automatically on start (append-only, transactional). Health: `GET /api/health`.

## Backup / rollback
- Back up Postgres (PITR) and the storage volume together; restoring one without the other leaves dangling references (QC reports them as missing media).
- Rollback = deploy previous build; migrations are additive so older code keeps working unless a migration note says otherwise.
