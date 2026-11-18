import { spawn } from 'node:child_process';
import type { Config } from '../config';

// All media tools run via spawn with argument arrays (no shell), local-file protocol only, a hard timeout,
// and an AbortSignal so cancelled/timed-out jobs kill the process.

export class MediaError extends Error {}

export interface RunOpts {
  timeoutMs?: number;
  signal?: AbortSignal;
  cwd?: string;
  /** Receives each stdout line (used for -progress). */
  onLine?: (line: string) => void;
  /** Collect raw stdout bytes instead of text (PCM decoding). */
  binary?: boolean;
  maxStdoutBytes?: number;
}

export interface RunResult {
  code: number;
  stdout: string;
  stdoutBuf: Buffer;
  stderr: string;
}

export function run(bin: string, args: string[], opts: RunOpts = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new MediaError('Aborted'));
    const child = spawn(bin, args, { cwd: opts.cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let outBytes = 0;
    let err = '';
    let lineBuf = '';
    let killedFor: string | null = null;
    const kill = (why: string) => {
      killedFor = why;
      child.kill('SIGKILL');
    };
    const timer = setTimeout(() => kill(`Timed out after ${opts.timeoutMs}ms`), opts.timeoutMs ?? 10 * 60_000);
    const onAbort = () => kill('Aborted');
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (d: Buffer) => {
      outBytes += d.length;
      if (opts.maxStdoutBytes && outBytes > opts.maxStdoutBytes) return kill('Output too large');
      out.push(d);
      if (opts.onLine) {
        lineBuf += d.toString('utf8');
        const lines = lineBuf.split('\n');
        lineBuf = lines.pop() ?? '';
        for (const l of lines) opts.onLine(l.trim());
      }
    });
    child.stderr.on('data', (d: Buffer) => {
      err += d.toString('utf8');
      if (err.length > 2_000_000) err = err.slice(-1_000_000); // keep the tail; analysis filters log here
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new MediaError(`Failed to start ${bin}: ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      if (killedFor) return reject(new MediaError(killedFor));
      const stdoutBuf = Buffer.concat(out);
      resolve({ code: code ?? -1, stdout: opts.binary ? '' : stdoutBuf.toString('utf8'), stdoutBuf, stderr: err });
    });
  });
}

/** Common safe input flags. `file` protocol only: blocks http/concat/etc. references inside media. */
export const SAFE_INPUT = ['-protocol_whitelist', 'file'];

export async function ffmpeg(cfg: Config, args: string[], opts: RunOpts = {}): Promise<RunResult> {
  const threads = cfg.ffmpegThreads > 0 ? ['-threads', String(cfg.ffmpegThreads)] : [];
  const r = await run(cfg.ffmpeg, ['-hide_banner', '-nostdin', '-y', ...threads, ...args], opts);
  if (r.code !== 0) throw new MediaError(`ffmpeg failed (${r.code}): ${tail(r.stderr)}`);
  return r;
}

let majorVersion: Promise<number> | null = null;
/** Installed ffmpeg major version (cached). Distro builds vary, e.g. Debian ships 5.x–7.x. */
export function ffmpegMajor(cfg: Config): Promise<number> {
  majorVersion ??= run(cfg.ffmpeg, ['-version'], { timeoutMs: 15_000 })
    .then((r) => Number(/ffmpeg version n?(\d+)/.exec(r.stdout)?.[1] ?? 0))
    .catch(() => 0);
  return majorVersion;
}

/** Reads the filter graph from a file: `-/filter_complex` on ffmpeg 7+, `-filter_complex_script` before that. */
export async function filterScriptArgs(cfg: Config, file: string): Promise<string[]> {
  return (await ffmpegMajor(cfg)) >= 7 ? ['-/filter_complex', file] : ['-filter_complex_script', file];
}

export const tail = (s: string, n = 600) => s.trim().split('\n').slice(-6).join(' | ').slice(-n);

// ---------- ffprobe ----------

export interface ProbeStream {
  index: number;
  codec_type: 'video' | 'audio' | 'subtitle' | 'data' | string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  channels?: number;
  sample_rate?: string;
  duration?: string;
  disposition?: { attached_pic?: number };
  tags?: Record<string, string>;
}
export interface ProbeResult {
  format: { format_name: string; duration?: string; bit_rate?: string; size?: string };
  streams: ProbeStream[];
}

/** Containers we accept. Anything else (playlists, concat, raw devices...) is rejected before processing. */
const ALLOWED_FORMATS = [
  'mov', 'mp4', 'm4a', '3gp', '3g2', 'mj2', 'matroska', 'webm', 'avi', 'mpegts', 'wav', 'mp3', 'flac', 'ogg', 'aac',
  'png_pipe', 'jpeg_pipe', 'webp_pipe', 'image2', 'gif', 'aiff', 'w64',
];

export async function probe(cfg: Config, file: string, signal?: AbortSignal): Promise<ProbeResult> {
  const r = await run(
    cfg.ffprobe,
    ['-v', 'error', ...SAFE_INPUT, '-print_format', 'json', '-show_format', '-show_streams', file],
    { timeoutMs: 60_000, signal, maxStdoutBytes: 5_000_000 },
  );
  // Strip the server path from ffprobe's message before it can reach a client.
  if (r.code !== 0) throw new MediaError(`Unrecognized or corrupt media: ${tail(r.stderr.split(file).join('file'), 200)}`);
  const parsed = JSON.parse(r.stdout) as ProbeResult;
  if (!parsed.format || !Array.isArray(parsed.streams)) throw new MediaError('Unrecognized media');
  return parsed;
}

const IMAGE_CODECS = new Set(['png', 'mjpeg', 'webp', 'bmp', 'gif', 'tiff']);

export interface MediaMeta {
  kind: 'video' | 'audio' | 'image';
  container: string;
  mime: string;
  ext: string;
  duration: number; // seconds, 0 for images
  width?: number;
  height?: number;
  fps?: number;
  videoCodec?: string;
  audioCodec?: string;
  hasAudio: boolean;
  hasVideo: boolean;
  audioChannels?: number;
  sampleRate?: number;
  bitRate?: number;
  rotation?: number;
}

function parseRate(r?: string): number | undefined {
  if (!r) return undefined;
  const [a, b] = r.split('/').map(Number);
  if (!a || !b) return undefined;
  return Math.round((a / b) * 1000) / 1000;
}

/** Classifies a probe result by content, never by file extension or client MIME. */
export function classify(p: ProbeResult): MediaMeta {
  const fmt = p.format.format_name ?? '';
  if (!fmt.split(',').some((f) => ALLOWED_FORMATS.includes(f))) throw new MediaError(`Unsupported container: ${fmt}`);
  const v = p.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const a = p.streams.find((s) => s.codec_type === 'audio');
  const duration = Number(p.format.duration ?? v?.duration ?? a?.duration ?? 0) || 0;
  const isImage = !!v && IMAGE_CODECS.has(v.codec_name ?? '') && (!a) && (duration === 0 || /pipe|image2|gif/.test(fmt));
  const common = {
    container: fmt,
    duration: isImage ? 0 : duration,
    width: v?.width,
    height: v?.height,
    fps: v ? parseRate(v.avg_frame_rate) ?? parseRate(v.r_frame_rate) : undefined,
    videoCodec: v?.codec_name,
    audioCodec: a?.codec_name,
    hasAudio: !!a,
    hasVideo: !!v,
    audioChannels: a?.channels,
    sampleRate: a?.sample_rate ? Number(a.sample_rate) : undefined,
    bitRate: p.format.bit_rate ? Number(p.format.bit_rate) : undefined,
    rotation: v?.tags?.rotate ? Number(v.tags.rotate) : undefined,
  };
  if (isImage) {
    const codec = v!.codec_name!;
    const map: Record<string, [string, string]> = {
      png: ['image/png', 'png'], mjpeg: ['image/jpeg', 'jpg'], webp: ['image/webp', 'webp'], gif: ['image/gif', 'gif'],
      bmp: ['image/bmp', 'bmp'], tiff: ['image/tiff', 'tiff'],
    };
    const [mime, ext] = map[codec] ?? ['application/octet-stream', 'bin'];
    return { kind: 'image', mime, ext, ...common };
  }
  if (v) {
    if (duration <= 0) throw new MediaError('Video has no duration');
    const ext = fmt.includes('webm') ? 'webm' : fmt.includes('matroska') ? 'mkv' : fmt.includes('avi') ? 'avi' : fmt.includes('mpegts') ? 'ts' : 'mp4';
    const mime = { webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo', ts: 'video/mp2t', mp4: 'video/mp4' }[ext]!;
    return { kind: 'video', mime, ext: ext === 'mp4' && fmt.startsWith('mov') ? 'mov' : ext, ...common };
  }
  if (a) {
    if (duration <= 0) throw new MediaError('Audio has no duration');
    const byFmt: [string, string, string][] = [
      ['wav', 'audio/wav', 'wav'], ['mp3', 'audio/mpeg', 'mp3'], ['flac', 'audio/flac', 'flac'], ['ogg', 'audio/ogg', 'ogg'],
      ['aac', 'audio/aac', 'aac'], ['aiff', 'audio/aiff', 'aiff'], ['w64', 'audio/wav', 'w64'],
    ];
    const hit = byFmt.find(([f]) => fmt.split(',').includes(f));
    const [, mime, ext] = hit ?? ['', 'audio/mp4', 'm4a'];
    return { kind: 'audio', mime, ext, ...common };
  }
  throw new MediaError('File contains no audio or video streams');
}

// ---------- analysis helpers built on ffmpeg filters ----------

const num = (s: string | undefined) => (s === undefined ? NaN : Number(s));

/** Scene changes via the `scene` score. Returns cut times in seconds. */
export async function detectScenes(cfg: Config, file: string, threshold = 0.3, signal?: AbortSignal): Promise<{ time: number; score: number }[]> {
  const r = await ffmpeg(cfg, [...SAFE_INPUT, '-i', file, '-an', '-vf', `scale=320:-2,select='gt(scene,${threshold})',metadata=print`, '-f', 'null', '-'], {
    timeoutMs: cfg.jobTimeoutMs, signal,
  });
  const out: { time: number; score: number }[] = [];
  const re = /pts_time:([\d.]+)[\s\S]*?lavfi\.scene_score=([\d.]+)/g;
  for (const m of r.stderr.matchAll(re)) out.push({ time: num(m[1]), score: num(m[2]) });
  return out;
}

export async function detectSilence(cfg: Config, file: string, noiseDb: number, minDur: number, signal?: AbortSignal): Promise<{ start: number; end: number }[]> {
  const r = await ffmpeg(cfg, [...SAFE_INPUT, '-i', file, '-vn', '-af', `silencedetect=noise=${noiseDb}dB:d=${minDur}`, '-f', 'null', '-'], {
    timeoutMs: cfg.jobTimeoutMs, signal,
  });
  return parseSilence(r.stderr);
}

export function parseSilence(stderr: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start: number | null = null;
  for (const line of stderr.split('\n')) {
    const s = /silence_start: (-?[\d.]+)/.exec(line);
    if (s) start = Math.max(0, num(s[1]));
    const e = /silence_end: ([\d.]+)/.exec(line);
    if (e && start !== null) {
      out.push({ start, end: num(e[1]) });
      start = null;
    }
  }
  // Trailing silence without silence_end runs to EOF; caller clamps using duration.
  if (start !== null) out.push({ start, end: Infinity });
  return out;
}

export interface QualityReport {
  black: { start: number; end: number }[];
  frozen: { start: number; end: number }[];
}

export async function detectQuality(cfg: Config, file: string, hasVideo: boolean, signal?: AbortSignal): Promise<QualityReport> {
  if (!hasVideo) return { black: [], frozen: [] };
  const r = await ffmpeg(cfg, [...SAFE_INPUT, '-i', file, '-an', '-vf', 'scale=320:-2,blackdetect=d=0.5:pix_th=0.10,freezedetect=n=0.003:d=2', '-f', 'null', '-'], {
    timeoutMs: cfg.jobTimeoutMs, signal,
  });
  return parseQuality(r.stderr);
}

export function parseQuality(stderr: string): QualityReport {
  const black = [...stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => ({ start: num(m[1]), end: num(m[2]) }));
  const frozen: { start: number; end: number }[] = [];
  let fs: number | null = null;
  for (const line of stderr.split('\n')) {
    const s = /freeze_start: ([\d.]+)/.exec(line);
    if (s) fs = num(s[1]);
    const e = /freeze_end: ([\d.]+)/.exec(line);
    if (e && fs !== null) {
      frozen.push({ start: fs, end: num(e[1]) });
      fs = null;
    }
  }
  if (fs !== null) frozen.push({ start: fs, end: Infinity });
  return { black, frozen };
}

export interface Loudness {
  meanDb: number;
  maxDb: number;
  clipping: boolean;
}

export async function measureLoudness(cfg: Config, file: string, signal?: AbortSignal): Promise<Loudness> {
  const r = await ffmpeg(cfg, [...SAFE_INPUT, '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { timeoutMs: cfg.jobTimeoutMs, signal });
  const mean = num(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1]);
  const max = num(/max_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1]);
  return { meanDb: mean, maxDb: max, clipping: max >= -0.1 };
}

/** Decodes mono PCM at `rate` Hz as Float32 samples in [-1,1]. */
export async function decodePcm(cfg: Config, file: string, rate: number, maxSeconds: number, signal?: AbortSignal): Promise<Float32Array> {
  const r = await ffmpeg(cfg, [...SAFE_INPUT, '-i', file, '-t', String(maxSeconds), '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-acodec', 'pcm_s16le', 'pipe:1'], {
    binary: true, timeoutMs: cfg.jobTimeoutMs, signal, maxStdoutBytes: rate * 2 * maxSeconds + 1_000_000,
  });
  const buf = r.stdoutBuf;
  const n = Math.floor(buf.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(i * 2) / 32768;
  return out;
}

/** Peak envelope for waveform drawing: `pointsPerSecond` max-abs values in [0,1]. */
export async function waveformPeaks(cfg: Config, file: string, durationSec: number, signal?: AbortSignal): Promise<{ pps: number; peaks: number[] }> {
  const rate = 4000;
  const pcm = await decodePcm(cfg, file, rate, Math.ceil(durationSec) + 1, signal);
  const pps = durationSec > 1800 ? 10 : 50;
  const win = Math.floor(rate / pps);
  const peaks: number[] = [];
  for (let i = 0; i < pcm.length; i += win) {
    let m = 0;
    for (let j = i; j < Math.min(i + win, pcm.length); j++) m = Math.max(m, Math.abs(pcm[j]!));
    peaks.push(Math.round(m * 1000) / 1000);
  }
  return { pps, peaks };
}
