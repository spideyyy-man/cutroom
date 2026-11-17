import {
  clipEnd, makeClip, segmentWords, splitLongCue, secondsToFrames, type Clip, type Timeline, type Word,
} from '@cutroom/shared';

// Deterministic editing logic. Every output carries a human-readable reason and the method that produced it.

export interface Range { start: number; end: number }
export interface CutProposal extends Range { kind: 'silence' | 'filler' | 'head' | 'tail'; reason: string }

const FILLERS = new Set(['um', 'uh', 'erm', 'er', 'ah', 'hmm', 'mm', 'uhm', 'umm']);
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Proposes cuts for long silences (keeping `padding` around speech) and isolated filler words. Times in seconds. */
export function proposeCuts(
  duration: number,
  silences: Range[],
  opts: { minSilence: number; padding: number; removeFillers: boolean },
  words: Word[] = [],
): CutProposal[] {
  const cuts: CutProposal[] = [];
  for (const s of silences) {
    const len = Math.min(s.end, duration) - s.start;
    if (len < opts.minSilence) continue;
    const atHead = s.start <= 0.05;
    const atTail = s.end >= duration - 0.05;
    const start = atHead ? 0 : s.start + opts.padding;
    const end = atTail ? duration : Math.min(duration, s.end) - opts.padding;
    if (end - start < 0.1) continue;
    cuts.push({
      start, end,
      kind: atHead ? 'head' : atTail ? 'tail' : 'silence',
      reason: atHead ? `Dead air at the start (${len.toFixed(1)} s)` : atTail ? `Dead air at the end (${len.toFixed(1)} s)` : `Pause of ${len.toFixed(1)} s at ${fmt(s.start)}`,
    });
  }
  if (opts.removeFillers)
    for (const w of words) {
      const token = w.text.toLowerCase().replace(/[^a-z]/g, '');
      if (!FILLERS.has(token)) continue;
      const start = Math.max(0, w.start - 0.03);
      const end = Math.min(duration, w.end + 0.03);
      if (cuts.some((c) => c.start <= start && c.end >= end)) continue;
      cuts.push({ start, end, kind: 'filler', reason: `Filler word "${w.text.trim()}" at ${fmt(w.start)}` });
    }
  return cuts.sort((a, b) => a.start - b.start);
}

/** [0, duration] minus the cuts; drops fragments shorter than `minKeep` seconds. */
export function keepRanges(duration: number, cuts: Range[], minKeep = 0.25): Range[] {
  const sorted = [...cuts].sort((a, b) => a.start - b.start);
  const out: Range[] = [];
  let cursor = 0;
  for (const c of sorted) {
    if (c.start > cursor) out.push({ start: cursor, end: Math.min(c.start, duration) });
    cursor = Math.max(cursor, c.end);
  }
  if (cursor < duration) out.push({ start: cursor, end: duration });
  return out.filter((r) => r.end - r.start >= minKeep);
}

export interface SyncInfo { audioAssetId: string; offsetSec: number; audioDuration: number }

/**
 * Rebuilds the main video track (and dialogue track when clean audio is synced) from kept source ranges.
 * Other tracks are left untouched. audioTime = videoTime + offsetSec.
 */
export function buildRoughCut(tl: Timeline, videoAssetId: string, keep: Range[], sync: SyncInfo | null): Timeline {
  const fps = tl.fps;
  const video: Clip[] = [];
  const dialogue: Clip[] = [];
  let cursor = 0;
  for (const r of keep) {
    let { start, end } = r;
    if (sync) {
      // Restrict to the span where both recordings exist.
      start = Math.max(start, -sync.offsetSec);
      end = Math.min(end, sync.audioDuration - sync.offsetSec);
    }
    const inF = secondsToFrames(start, fps);
    const dur = secondsToFrames(end, fps) - inF;
    if (dur < 1) continue;
    video.push(makeClip({ type: 'media', assetId: videoAssetId, start: cursor, duration: dur, sourceIn: inF, volume: sync ? 0 : 1, origin: 'rule' }));
    if (sync)
      dialogue.push(makeClip({ type: 'media', assetId: sync.audioAssetId, start: cursor, duration: dur, sourceIn: secondsToFrames(start + sync.offsetSec, fps), origin: 'rule' }));
    cursor += dur;
  }
  return {
    ...tl,
    tracks: tl.tracks.map((t) =>
      t.kind === 'video' && t.id === firstOf(tl, 'video') ? { ...t, clips: video }
        : t.kind === 'dialogue' && t.id === firstOf(tl, 'dialogue') && sync ? { ...t, clips: dialogue }
          : t),
  };
}

const firstOf = (tl: Timeline, kind: string) => tl.tracks.find((t) => t.kind === kind)?.id;

export interface TranscriptSeg { start: number; end: number; text: string; words?: Word[] }

/**
 * Maps source-time transcript words onto the timeline through the clips that use each asset,
 * so captions follow the edit. Returns timeline-time words (seconds).
 */
export function timelineWords(tl: Timeline, transcripts: Map<string, TranscriptSeg[]>): Word[] {
  const fps = tl.fps;
  const sourceKinds = ['dialogue', 'video'];
  let clips: Clip[] = [];
  for (const kind of sourceKinds) {
    clips = tl.tracks.filter((t) => t.kind === kind && !t.muted).flatMap((t) => t.clips).filter((c) => c.assetId && transcripts.has(c.assetId));
    if (clips.length) break;
  }
  const out: Word[] = [];
  for (const c of clips) {
    const srcIn = c.sourceIn / fps;
    const srcOut = (c.sourceIn + c.duration) / fps;
    const shift = c.start / fps - srcIn;
    for (const seg of transcripts.get(c.assetId!)!) {
      if (seg.end <= srcIn || seg.start >= srcOut) continue;
      const words = seg.words?.length ? seg.words : splitLongCue({ start: seg.start, end: seg.end, text: seg.text }, 12).map((x) => ({ text: x.text, start: x.start, end: x.end }));
      for (const w of words) {
        const mid = (w.start + w.end) / 2;
        if (mid < srcIn || mid >= srcOut) continue;
        out.push({ text: w.text, start: Math.max(w.start, srcIn) + shift, end: Math.min(w.end, srcOut) + shift });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export function captionClips(tl: Timeline, words: Word[], maxChars: number): Clip[] {
  const fps = tl.fps;
  const cues = segmentWords(words, { maxChars, maxDuration: 5, maxGap: 0.6 });
  const clips: Clip[] = [];
  let lastEnd = 0;
  for (const cue of cues) {
    const start = Math.max(lastEnd, secondsToFrames(cue.start, fps));
    const end = Math.max(start + 1, secondsToFrames(cue.end, fps));
    clips.push(makeClip({
      type: 'text', template: 'caption', start, duration: end - start, text: cue.text, origin: 'rule',
      words: cue.words?.map((w) => ({ text: w.text.trim(), start: Math.max(0, secondsToFrames(w.start, fps) - start), end: Math.max(0, secondsToFrames(w.end, fps) - start) })),
    }));
    lastEnd = end;
  }
  return clips;
}

// ---------- B-roll ----------

const STOP = new Set('a an and are as at be but by for from has have i in is it its of on or so that the this to was we were will with you your our they them then there here what when where which who why how not just very really can about into out up down over also more most some any all do does did'.split(' '));

export const keywords = (s: string) =>
  [...new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')))].filter((w) => w.length > 2);

export interface BrollCandidate { id: string; name: string; text: string; duration: number }
export interface Moment { start: number; end: number; text: string }
export interface BrollProposal {
  moment: Moment;
  ranked: { assetId: string; score: number; matched: string[] }[];
  reason: string;
}

/** Ranks user B-roll for each moment by keyword overlap with asset name/description/tags/AI description. */
export function proposeBroll(moments: Moment[], candidates: BrollCandidate[], maxPlacements = 8): BrollProposal[] {
  const cand = candidates.map((c) => ({ ...c, kw: new Set(keywords(`${c.name} ${c.text}`)) }));
  const proposals: BrollProposal[] = [];
  for (const m of moments) {
    const mk = keywords(m.text);
    const ranked = cand
      .map((c) => {
        const matched = mk.filter((k) => c.kw.has(k));
        return { assetId: c.id, score: matched.length / Math.max(3, mk.length), matched };
      })
      .filter((r) => r.matched.length > 0)
      .sort((a, b) => b.score - a.score);
    if (ranked.length) proposals.push({ moment: m, ranked: ranked.slice(0, 5), reason: `Mentions ${ranked[0]!.matched.map((k) => `"${k}"`).join(', ')}` });
  }
  return proposals.sort((a, b) => b.ranked[0]!.score - a.ranked[0]!.score).slice(0, maxPlacements).sort((a, b) => a.moment.start - b.moment.start);
}

/** Without a transcript: suggest cutaways inside long uninterrupted A-roll clips. */
export function longShotMoments(tl: Timeline, minSec = 8): Moment[] {
  const v = tl.tracks.find((t) => t.kind === 'video');
  if (!v) return [];
  return v.clips
    .filter((c) => c.duration / tl.fps >= minSec)
    .map((c) => {
      const mid = (c.start + clipEnd(c) / 1) / 2 / tl.fps;
      return { start: mid - 1.5, end: mid + 1.5, text: '' };
    });
}
