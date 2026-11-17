import { describe, expect, it } from 'vitest';
import { align, fft, onsetEnvelope } from '../src/media/correlate';

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}

/** Speech-like signal: random bursts of noise with silences. */
function bursts(seconds: number, rate: number, seed: number): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(seconds * rate);
  let i = 0;
  while (i < out.length) {
    const on = Math.floor(rate * (0.1 + Math.abs(r()) * 0.4));
    const off = Math.floor(rate * (0.05 + Math.abs(r()) * 0.3));
    const amp = 0.2 + Math.abs(r()) * 0.6;
    for (let j = 0; j < on && i < out.length; j++, i++) out[i] = r() * amp;
    i += off;
  }
  return out;
}

describe('fft', () => {
  it('inverts', () => {
    const re = Float64Array.from([1, 2, 3, 4, 0, 0, 0, 0]);
    const im = new Float64Array(8);
    fft(re, im);
    fft(re, im, true);
    expect(Array.from(re).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 2, 3, 4, 0, 0, 0, 0]);
  });
});

describe('align', () => {
  const rate = 8000;
  const source = bursts(40, rate, 7);

  for (const offset of [2.5, -1.25, 0]) {
    it(`recovers offset ${offset}s from a different-gain, noisy copy`, () => {
      // audioTime = videoTime + offset  => audio[t + offset] = video[t]
      const video = source.slice(5 * rate, 35 * rate);
      const start = Math.round((5 + offset) * rate);
      const n = rng(99);
      const audio = source.slice(start, start + 30 * rate).map((v) => v * 0.3 + n() * 0.01);
      const ev = onsetEnvelope(video, rate, 1000);
      const ea = onsetEnvelope(audio, rate, 1000);
      // video[t] = source[5 + t], audio[u] = source[5 + offset + u]  =>  audioTime = videoTime - offset
      const res = align(ev, ea, 1000, 10);
      expect(res.offsetSec).toBeCloseTo(-offset, 2);
      expect(res.usable).toBe(true);
    });
  }

  it('does not alias when the search window exceeds the clip length (regression)', () => {
    const video = source.slice(5 * rate, 15 * rate); // 10 s clip
    const audio = source.slice(Math.round(4.25 * rate), Math.round(15.25 * rate)); // starts 0.75 s earlier
    const res = align(onsetEnvelope(video, rate, 1000), onsetEnvelope(audio, rate, 1000), 1000, 60);
    expect(res.offsetSec).toBeCloseTo(0.75, 2);
    expect(res.usable).toBe(true);
    expect(Number.isFinite(res.confidence)).toBe(true);
  });

  it('reports unusable for unrelated signals', () => {
    const a = onsetEnvelope(bursts(20, rate, 1), rate, 1000);
    const b = onsetEnvelope(bursts(20, rate, 2), rate, 1000);
    const res = align(a, b, 1000, 10);
    expect(res.usable).toBe(false);
  });
});
