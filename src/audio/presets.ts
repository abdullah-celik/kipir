import type { Chord, SongSection, SongSpec } from '../routine/types';

/** Generated music styles a routine can use (no licensing involved). */
export type MusicPreset = 'neon' | 'groove' | 'folk' | 'metronome';
export const MUSIC_PRESETS: MusicPreset[] = ['neon', 'groove', 'folk', 'metronome'];

// Hicaz-flavoured melody on D (D Eb F# G A Bb C), one note per eighth, 4 bars.
export const HALAY_MELODY = [
  69, 69, 70, 69, 67, 66, 67, 69,
  70, 72, 70, 69, 67, 66, 67, 0,
  66, 67, 69, 70, 69, 67, 66, 63,
  62, 63, 66, 67, 66, 63, 62, 0,
];

interface PresetDef {
  progression: Chord[];
  melody?: number[];
  intro: SongSection;
  a: SongSection;
  b: SongSection;
}

const PRESETS: Record<MusicPreset, PresetDef> = {
  neon: {
    progression: [
      { bass: 33, notes: [57, 60, 64] },
      { bass: 29, notes: [57, 60, 65] },
      { bass: 36, notes: [55, 60, 64] },
      { bass: 31, notes: [55, 59, 62] },
    ],
    intro: { bars: 0, kick: true, hats: true, pad: true },
    a: { bars: 0, kick: true, clap: true, hats: true, bass: true, pad: true, stabs: true },
    b: { bars: 0, kick: true, clap: true, hats: true, bass: true, pad: true, arp: true },
  },
  groove: {
    progression: [
      { bass: 36, notes: [60, 63, 67] },
      { bass: 32, notes: [60, 63, 68] },
      { bass: 39, notes: [58, 63, 67] },
      { bass: 34, notes: [58, 62, 65] },
    ],
    intro: { bars: 0, kick: true, hats: true, pad: true, arp: true },
    a: { bars: 0, kick: true, clap: true, hats: true, bass: true, pad: true, stabs: true },
    b: { bars: 0, kick: true, clap: true, hats: true, bass: true, pad: true, arp: true, stabs: true },
  },
  folk: {
    progression: [{ bass: 38, notes: [50, 57, 62] }],
    melody: HALAY_MELODY,
    intro: { bars: 0, davul: true, pad: true },
    a: { bars: 0, davul: true, pad: true, zurna: true },
    b: { bars: 0, davul: true, pad: true, zurna: true, hats: true },
  },
  metronome: {
    progression: [{ bass: 33, notes: [57, 60, 64] }],
    intro: { bars: 0, click: true },
    a: { bars: 0, click: true },
    b: { bars: 0, click: true },
  },
};

/** Bars before the first move: 1 count-in bar + 2 intro bars. */
export const LEAD_IN_BARS = 3;

/**
 * Builds a song: count-in, 2 intro bars, then alternating 8-bar A/B sections
 * covering `bodyBars`, and a final hit.
 */
export function buildSong(preset: MusicPreset, bodyBars: number): SongSpec {
  const p = PRESETS[preset];
  const sections: SongSection[] = [
    { bars: 1, click: true },
    { ...p.intro, bars: 2 },
  ];
  let left = Math.max(1, Math.ceil(bodyBars));
  let useA = true;
  while (left > 0) {
    const bars = Math.min(8, left);
    sections.push({ ...(useA ? p.a : p.b), bars });
    left -= bars;
    useA = !useA;
  }
  return { progression: p.progression, melody: p.melody, sections, endHit: true };
}
