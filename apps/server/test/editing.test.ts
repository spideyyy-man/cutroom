import { describe, expect, it } from 'vitest';
import { emptyTimeline, timelineDuration, validateTimeline } from '@cutroom/shared';
import { buildRoughCut, captionClips, keepRanges, proposeBroll, proposeCuts, timelineWords } from '../src/editing';

describe('rough cut', () => {
  const silences = [{ start: 0, end: 1.2 }, { start: 5, end: 6.5 }, { start: 8, end: 8.3 }, { start: 12, end: 15 }];

  it('proposes silence, head and tail cuts with padding', () => {
    const cuts = proposeCuts(15, silences, { minSilence: 0.7, padding: 0.15, removeFillers: true }, [{ text: 'um', start: 3, end: 3.3 }]);
    expect(cuts.map((c) => c.kind)).toEqual(['head', 'filler', 'silence', 'tail']);
    expect(cuts[0]).toMatchObject({ start: 0, end: 1.05 });
    expect(cuts[2]!.start).toBeCloseTo(5.15);
    expect(cuts[3]).toMatchObject({ end: 15 });
  });

  it('computes kept ranges', () => {
    expect(keepRanges(10, [{ start: 0, end: 1 }, { start: 4, end: 5 }, { start: 9.9, end: 10 }])).toEqual([{ start: 1, end: 4 }, { start: 5, end: 9.9 }]);
  });

  it('builds a contiguous video + synced dialogue sequence', () => {
    const tl = emptyTimeline(30, 1920, 1080);
    const keep = [{ start: 1, end: 4 }, { start: 5, end: 9 }];
    const out = buildRoughCut(tl, 'vid', keep, { audioAssetId: 'aud', offsetSec: 0.5, audioDuration: 20 });
    const v = out.tracks.find((t) => t.kind === 'video')!.clips;
    const a = out.tracks.find((t) => t.kind === 'dialogue')!.clips;
    expect(v.map((c) => [c.start, c.duration, c.sourceIn, c.volume])).toEqual([[0, 90, 30, 0], [90, 120, 150, 0]]);
    expect(a.map((c) => [c.start, c.duration, c.sourceIn])).toEqual([[0, 90, 45], [90, 120, 165]]);
    expect(timelineDuration(out)).toBe(210);
    expect(validateTimeline(out)).toEqual([]);
  });

  it('clips to the overlap when clean audio starts later', () => {
    const tl = emptyTimeline(30, 1920, 1080);
    const out = buildRoughCut(tl, 'vid', [{ start: 0, end: 4 }], { audioAssetId: 'aud', offsetSec: -2, audioDuration: 100 });
    const a = out.tracks.find((t) => t.kind === 'dialogue')!.clips[0]!;
    expect([a.sourceIn, a.duration]).toEqual([0, 60]);
  });
});

describe('captions follow the edit', () => {
  it('maps source words through cut clips onto timeline time', () => {
    let tl = emptyTimeline(10, 1920, 1080);
    tl = buildRoughCut(tl, 'vid', [{ start: 0, end: 2 }, { start: 5, end: 7 }], null);
    const words = timelineWords(tl, new Map([['vid', [
      { start: 0, end: 2, text: 'Hello there.', words: [{ text: 'Hello', start: 0.2, end: 0.6 }, { text: 'there.', start: 0.7, end: 1.2 }] },
      { start: 3, end: 4, text: 'cut words', words: [{ text: 'cut', start: 3, end: 3.5 }, { text: 'words', start: 3.5, end: 4 }] },
      { start: 5, end: 7, text: 'Second part', words: [{ text: 'Second', start: 5.1, end: 5.5 }, { text: 'part', start: 5.6, end: 6 }] },
    ]]]));
    expect(words.map((w) => w.text)).toEqual(['Hello', 'there.', 'Second', 'part']);
    expect(words[2]!.start).toBeCloseTo(2.1);
    const caps = captionClips(tl, words, 42);
    expect(caps.map((c) => c.text)).toEqual(['Hello there.', 'Second part']);
    expect(caps[1]!.start).toBe(21);
    expect(caps[1]!.words![0]!.start).toBe(0);
  });
});

describe('b-roll', () => {
  it('ranks by keyword overlap and explains why', () => {
    const p = proposeBroll(
      [{ start: 1, end: 4, text: 'We roast the coffee beans every morning' }, { start: 5, end: 8, text: 'Thanks for watching' }],
      [
        { id: 'a', name: 'coffee-roaster', text: 'beans roasting in drum', duration: 10 },
        { id: 'b', name: 'city skyline', text: '', duration: 10 },
      ],
    );
    expect(p).toHaveLength(1);
    expect(p[0]!.ranked[0]!.assetId).toBe('a');
    expect(p[0]!.reason).toMatch(/coffee/);
  });
});
