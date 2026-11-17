// Standalone worker for production (API runs with INLINE_WORKER=false). Requires DATABASE_URL (shared Postgres).
import { loadConfig } from './config';
import { migrate, openDb } from './db';
import { localStorage } from './storage';
import { Worker } from './jobs';
import { buildHandlers } from './processing';
import { renderHandler } from './render/render';
import { detectProviders } from './providers';

const cfg = loadConfig();
if (!cfg.databaseUrl) throw new Error('A separate worker needs DATABASE_URL (embedded PGlite is single-process)');
const db = await openDb(cfg.databaseUrl, cfg.dataDir);
await migrate(db);
const ctx = { cfg, db, storage: localStorage(cfg.storageDir) };
const worker = new Worker(ctx, buildHandlers(await detectProviders(cfg), { render: renderHandler }), cfg.workerConcurrency);
await worker.start();
console.log(`worker ${worker.id} started, concurrency ${cfg.workerConcurrency}`);
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => void worker.stop().then(() => db.close()).finally(() => process.exit(0)));
