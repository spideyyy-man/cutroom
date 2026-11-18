import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from './config';
import { ffmpeg, run, SAFE_INPUT } from './media/ffmpeg';
import { PermanentError } from './jobs';

// Provider-independent contracts. Each adapter reports availability; nothing here fabricates output.

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  words?: { text: string; start: number; end: number }[];
}
export interface TranscriptResult {
  provider: string;
  language: string | null;
  segments: TranscriptSegment[];
}

export interface TranscriptionProvider {
  name: string;
  transcribe(file: string, language: string, signal: AbortSignal, tmpDir: string): Promise<TranscriptResult>;
}

export interface VisionProvider {
  name: string;
  describe(images: { jpeg: Buffer; time: number }[], signal: AbortSignal): Promise<{ summary: string; tags: string[]; shots: { time: number; description: string }[] }>;
}

export interface ProviderStatus {
  transcription: { name: string | null; available: boolean; reason: string };
  vision: { name: string | null; available: boolean; reason: string };
}

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/transcribe.py');

async function extractSpeechAudio(cfg: Config, file: string, out: string, signal: AbortSignal) {
  // 16 kHz mono, 32 kbps mp3: ~14 MB/hour (OpenAI limit is 25 MB per request).
  await ffmpeg(cfg, [...SAFE_INPUT, '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', out], { signal, timeoutMs: cfg.jobTimeoutMs });
}

function openaiTranscriber(cfg: Config): TranscriptionProvider {
  return {
    name: 'openai:whisper-1',
    async transcribe(file, language, signal, tmpDir) {
      const mp3 = path.join(tmpDir, 'speech.mp3');
      await extractSpeechAudio(cfg, file, mp3, signal);
      const buf = await fsp.readFile(mp3);
      if (buf.length > 24 * 1024 * 1024) throw new PermanentError('Audio longer than ~1.6 h exceeds the OpenAI upload limit');
      const form = new FormData();
      form.append('file', new Blob([buf], { type: 'audio/mpeg' }), 'speech.mp3');
      form.append('model', 'whisper-1');
      form.append('response_format', 'verbose_json');
      form.append('timestamp_granularities[]', 'word');
      form.append('timestamp_granularities[]', 'segment');
      if (language) form.append('language', language.slice(0, 2));
      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST', headers: { Authorization: `Bearer ${cfg.openaiApiKey}` }, body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(15 * 60_000)]),
      });
      if (!res.ok) {
        const msg = `OpenAI transcription failed: HTTP ${res.status}`;
        throw res.status === 401 || res.status === 400 ? new PermanentError(msg) : new Error(msg);
      }
      const j = (await res.json()) as {
        language?: string;
        segments?: { start: number; end: number; text: string }[];
        words?: { word: string; start: number; end: number }[];
      };
      const words = (j.words ?? []).map((w) => ({ text: w.word, start: w.start, end: w.end }));
      const segments = (j.segments ?? []).map((s) => ({
        start: s.start, end: s.end, text: s.text.trim(),
        words: words.filter((w) => w.start >= s.start - 0.01 && w.start < s.end),
      }));
      return { provider: this.name, language: j.language ?? null, segments };
    },
  };
}

function localWhisper(cfg: Config): TranscriptionProvider {
  return {
    name: `faster-whisper:${cfg.whisperModel}`,
    async transcribe(file, language, signal, tmpDir) {
      const wav = path.join(tmpDir, 'speech.wav');
      await ffmpeg(cfg, [...SAFE_INPUT, '-i', file, '-vn', '-ac', '1', '-ar', '16000', wav], { signal, timeoutMs: cfg.jobTimeoutMs });
      const r = await run(cfg.whisperPython, ['-I', SCRIPT, wav, cfg.whisperModel, language || ''], { signal, timeoutMs: cfg.jobTimeoutMs, maxStdoutBytes: 50_000_000 });
      if (r.code !== 0) throw new Error(`Local transcription failed: ${r.stderr.trim().split('\n').slice(-3).join(' | ')}`);
      const j = JSON.parse(r.stdout) as TranscriptResult;
      return { ...j, provider: this.name };
    },
  };
}

function anthropicVision(cfg: Config): VisionProvider {
  return {
    name: `anthropic:${cfg.anthropicModel}`,
    async describe(images, signal) {
      const content = [
        ...images.flatMap((img) => [
          { type: 'text', text: `Frame at ${img.time.toFixed(1)}s:` },
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.jpeg.toString('base64') } },
        ]),
        {
          type: 'text',
          text: 'These are frames from one video clip. Describe only what is visible. Reply with JSON only: ' +
            '{"summary": string (one sentence), "tags": string[] (max 10 lowercase nouns), "shots": [{"time": number, "description": string}]}',
        },
      ];
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': cfg.anthropicApiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: cfg.anthropicModel, max_tokens: 1024, messages: [{ role: 'user', content }] }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
      });
      if (!res.ok) throw new Error(`Vision request failed: HTTP ${res.status}`);
      const j = (await res.json()) as { content: { type: string; text?: string }[] };
      const text = j.content.find((c) => c.type === 'text')?.text ?? '';
      const json = /\{[\s\S]*\}/.exec(text)?.[0];
      if (!json) throw new Error('Vision response was not JSON');
      const parsed = JSON.parse(json) as { summary?: unknown; tags?: unknown; shots?: unknown };
      return {
        summary: String(parsed.summary ?? '').slice(0, 500),
        tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 10) : [],
        shots: Array.isArray(parsed.shots)
          ? parsed.shots.slice(0, 20).map((s: { time?: unknown; description?: unknown }) => ({ time: Number(s.time) || 0, description: String(s.description ?? '').slice(0, 300) }))
          : [],
      };
    },
  };
}

export interface Providers {
  transcription: TranscriptionProvider | null;
  vision: VisionProvider | null;
  status: ProviderStatus;
}

export async function detectProviders(cfg: Config): Promise<Providers> {
  let transcription: TranscriptionProvider | null = null;
  let tReason = 'No transcription provider configured. Add an OpenAI key or a local Whisper in Settings → AI providers. You can still import SRT/VTT transcripts.';
  if (cfg.openaiApiKey) {
    transcription = openaiTranscriber(cfg);
    tReason = 'OpenAI Whisper API (key configured; use Test in Settings to verify it)';
  } else if (cfg.whisperPython) {
    const r = await run(cfg.whisperPython, ['-I', '-c', 'import faster_whisper'], { timeoutMs: 60_000 }).catch(() => null);
    if (r?.code === 0) {
      transcription = localWhisper(cfg);
      tReason = `Local faster-whisper (${cfg.whisperModel}) on CPU`;
    } else tReason = 'Local Whisper is set, but faster-whisper could not be imported from that Python. Check Settings → AI providers.';
  }
  const vision = cfg.anthropicApiKey ? anthropicVision(cfg) : null;
  return {
    transcription,
    vision,
    status: {
      transcription: { name: transcription?.name ?? null, available: !!transcription, reason: tReason },
      vision: {
        name: vision?.name ?? null,
        available: !!vision,
        reason: vision ? 'Anthropic vision (key configured; use Test in Settings to verify it)' : 'No vision provider. Add an Anthropic key in Settings → AI providers to enable shot descriptions. Add descriptions and tags manually meanwhile.',
      },
    },
  };
}
