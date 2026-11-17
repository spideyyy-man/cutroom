import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Env ${name} must be a number`);
  return n;
}

export interface Config {
  env: 'development' | 'production' | 'test';
  port: number;
  host: string;
  /** Postgres URL. Empty = embedded PGlite in dataDir (dev/test only). */
  databaseUrl: string;
  dataDir: string;
  storageDir: string;
  tmpDir: string;
  maxUploadBytes: number;
  maxFilesPerUpload: number;
  maxAssetsPerProject: number;
  cookieSecure: boolean;
  sessionDays: number;
  /** Run the job worker inside the API process. */
  inlineWorker: boolean;
  workerConcurrency: number;
  ffmpeg: string;
  ffprobe: string;
  ffmpegThreads: number;
  jobTimeoutMs: number;
  webDist: string;
  brandName: string;
  openaiApiKey: string;
  anthropicApiKey: string;
  anthropicModel: string;
  whisperPython: string;
  whisperModel: string;
  storage: 'local' | 's3';
  s3: { bucket: string; region: string; endpoint: string; forcePathStyle: boolean; accessKeyId: string; secretAccessKey: string };
  signedUrlTtlSec: number;
  cacheDays: number;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const env = (process.env.NODE_ENV as Config['env']) ?? 'development';
  const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(root, 'data'));
  const cfg: Config = {
    env,
    port: num('PORT', 8787),
    host: process.env.HOST ?? '127.0.0.1',
    databaseUrl: process.env.DATABASE_URL ?? '',
    dataDir,
    storageDir: path.join(dataDir, 'storage'),
    tmpDir: path.join(dataDir, 'tmp'),
    maxUploadBytes: num('MAX_UPLOAD_MB', 4096) * 1024 * 1024,
    maxFilesPerUpload: num('MAX_FILES_PER_UPLOAD', 20),
    maxAssetsPerProject: num('MAX_ASSETS_PER_PROJECT', 500),
    cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : env === 'production',
    sessionDays: num('SESSION_DAYS', 14),
    inlineWorker: (process.env.INLINE_WORKER ?? 'true') === 'true',
    workerConcurrency: num('WORKER_CONCURRENCY', 2),
    ffmpeg: process.env.FFMPEG_PATH ?? 'ffmpeg',
    ffprobe: process.env.FFPROBE_PATH ?? 'ffprobe',
    ffmpegThreads: num('FFMPEG_THREADS', 0),
    jobTimeoutMs: num('JOB_TIMEOUT_MIN', 60) * 60_000,
    webDist: path.join(root, 'apps/web/dist'),
    brandName: process.env.BRAND_NAME ?? 'Cutroom',
    openaiApiKey: process.env.OPENAI_API_KEY ?? '',
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
    anthropicModel: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
    whisperPython: process.env.WHISPER_PYTHON ?? '',
    whisperModel: process.env.WHISPER_MODEL ?? 'base',
    storage: process.env.STORAGE === 's3' ? 's3' : 'local',
    s3: {
      bucket: process.env.S3_BUCKET ?? '',
      region: process.env.S3_REGION ?? 'auto',
      endpoint: process.env.S3_ENDPOINT ?? '',
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
    },
    signedUrlTtlSec: num('SIGNED_URL_TTL_SEC', 900),
    cacheDays: num('STORAGE_CACHE_DAYS', 3),
    ...overrides,
  };
  if (cfg.storage === 's3' && !cfg.s3.bucket) throw new Error('STORAGE=s3 requires S3_BUCKET');
  if (cfg.env === 'production' && !cfg.databaseUrl) throw new Error('DATABASE_URL is required in production');
  return cfg;
}
