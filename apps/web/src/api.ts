// Thin typed client. Every mutating call carries the CSRF header the server requires.

export class ApiError extends Error {
  constructor(public status: number, message: string, public code: string) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'x-requested-with': 'cutroom', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) throw new ApiError(res.status, (data && typeof data === 'object' && 'error' in data ? String(data.error) : res.statusText) || 'Request failed', data?.code ?? 'error');
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body: unknown = {}) => request<T>('POST', url, body),
  put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
  patch: <T>(url: string, body: unknown) => request<T>('PATCH', url, body),
  del: <T>(url: string) => request<T>('DELETE', url),
};

/** Single-file upload with progress (XHR exposes upload progress; fetch does not). */
export function uploadFile(projectId: string, file: File, onProgress: (f: number) => void, signal?: AbortSignal): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/projects/${projectId}/assets`);
    xhr.setRequestHeader('x-requested-with', 'cutroom');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        const r = data.results?.[0];
        if (r) return resolve(r);
        reject(new ApiError(xhr.status, data.error ?? 'Upload failed', data.code ?? 'error'));
      } catch {
        reject(new ApiError(xhr.status, 'Upload failed', 'error'));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'Network error during upload', 'network'));
    xhr.onabort = () => reject(new ApiError(0, 'Upload cancelled', 'aborted'));
    signal?.addEventListener('abort', () => xhr.abort());
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

// ---------- response types ----------

export interface Project {
  id: string;
  name: string;
  settings: import('@cutroom/shared').ProjectSettings;
  stage: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  thumbnail_asset_id: string | null;
  asset_count?: number;
  active_jobs?: number;
  role?: 'owner' | 'editor' | 'viewer';
}

export interface MediaMeta {
  kind?: string; duration?: number; width?: number; height?: number; fps?: number; videoCodec?: string; audioCodec?: string;
  hasAudio?: boolean; hasVideo?: boolean; audioChannels?: number; sampleRate?: number; container?: string; bitRate?: number; cues?: number;
}

export interface Asset {
  id: string;
  project_id: string;
  kind: 'video' | 'audio' | 'image' | 'subtitle';
  role: string;
  name: string;
  original_name: string;
  size: number;
  mime: string;
  status: 'processing' | 'ready' | 'failed';
  metadata: MediaMeta;
  description: string;
  tags: string[];
  error: string | null;
  created_at: string;
  analysis_count?: number;
  has_transcript?: boolean;
}

export interface UploadResult extends Partial<Asset> {
  name: string;
  error?: string | null;
  duplicateOf?: string;
}

export interface Job {
  id: string; asset_id: string | null; type: string; status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress: number; error: string | null; attempts: number; max_attempts: number; result: any; created_at: string; finished_at: string | null;
}

export interface AnalysisResult { kind: string; method: string; provider: string; source: 'real' | 'manual' | 'rule' | 'unavailable'; data: any; error: string | null; created_at: string }
export interface TranscriptSegment { start: number; end: number; text: string; words?: { text: string; start: number; end: number }[] }
export interface AssetDetail extends Asset {
  analysis: AnalysisResult[];
  transcript: { provider: string; source: 'real' | 'manual'; language: string | null; text: string; segments: TranscriptSegment[]; updated_at: string } | null;
}

export interface SyncRecord {
  id: string; video_asset_id: string; audio_asset_id: string; offset_ms: number; confidence: number | null; method: string;
  detail: { usable?: boolean; reason?: string; peak?: number; prominence?: number }; approved: boolean; updated_at: string;
}

export interface Suggestion { id: string; kind: 'cut' | 'broll'; status: 'pending' | 'accepted' | 'rejected' | 'applied'; payload: any; reason: string; confidence: number | null; method: string; created_at: string }

export interface QcIssue { severity: 'error' | 'warning' | 'info'; stage: string; message: string; clipId?: string; at?: number }

export interface ExportRow {
  id: string; settings: any; timeline_revision: number; status: string; size: number | null; probe: MediaMeta | null; error: string | null;
  qc: { checks: { id: string; ok: boolean; warn?: boolean; detail: string }[]; warnings: string[] } | null; created_at: string; finished_at: string | null; job_id: string | null; progress: number | null;
}

export interface ProviderStatus {
  transcription: { name: string | null; available: boolean; reason: string };
  vision: { name: string | null; available: boolean; reason: string };
}

export const fileUrl = (assetId: string, variant: 'original' | 'thumb' | 'proxy' | 'waveform' | 'preview' = 'original') => `/api/assets/${assetId}/file?variant=${variant}`;
