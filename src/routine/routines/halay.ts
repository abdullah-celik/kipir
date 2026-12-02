import { POSES, type PoseName } from '../poses';
import { barStart, sequence } from '../build';
import type { Routine } from '../types';

/*
 * A simple halay-inspired routine: W-arms (little fingers linked), side steps
 * to the right, a knee dip, and the leader's handkerchief (mendil) wave.
 * Hand-made by Kıpır; not a recording or a copy of any performance.
 */

// Hicaz-flavoured melody on D (D Eb F# G A Bb C), one note per eighth, 4 bars.
const MELODY = [
  69, 69, 70, 69, 67, 66, 67, 69,
  70, 72, 70, 69, 67, 66, 67, 0,
  66, 67, 69, 70, 69, 67, 66, 63,
  62, 63, 66, 67, 66, 63, 62, 0,
];

const A: PoseName[] = [
  'halayHoldStep', 'halayHoldTogether', 'halayHoldStep', 'halayHoldDip',
  'halayHoldStep', 'halayHoldTogether', 'halayLowStep', 'mendil',
];
const B: PoseName[] = [
  'halayLowStep', 'halayLowTogether', 'halayLowStep', 'halayLowDip',
  'halayHoldStep', 'halayHoldDip', 'mendil', 'mendilLeft',
];

// Steps and dips are what halay is about, so legs count more there. Feet
// together is just standing, so on those moves only the arms are scored.
const legWeights = (name: PoseName) =>
  name.includes('Step') || name.includes('Dip')
    ? { lThigh: 0.8, lShin: 0.8, rThigh: 0.8, rShin: 0.8 }
    : name.includes('Together')
      ? { lThigh: 0, lShin: 0, rThigh: 0, rShin: 0 }
      : undefined;

// Bars: 1 count-in, 2 intro, 8 A, 8 B, 8 A, end hit.
export const halay: Routine = {
  id: 'halay',
  title: { en: 'Halay', tr: 'Halay' },
  level: 2,
  bpm: 100,
  beatsPerBar: 4,
  countInBeats: 4,
  theme: 'folk-neon',
  credits: 'Halay-inspired choreography and music: Kıpır (generated in the browser)',
  song: {
    progression: [{ bass: 38, notes: [50, 57, 62] }], // D drone
    melody: MELODY,
    endHit: true,
    sections: [
      { bars: 1, click: true },
      { bars: 2, davul: true, pad: true },
      { bars: 8, davul: true, pad: true, zurna: true },
      { bars: 8, davul: true, pad: true, zurna: true, hats: true },
      { bars: 8, davul: true, pad: true, zurna: true },
    ],
  },
  moves: [
    { beat: barStart(2), pose: POSES.halayHold },
    ...sequence(barStart(3), 2, [...A, ...A], legWeights),
    ...sequence(barStart(11), 2, [...B, ...B], legWeights),
    ...sequence(barStart(19), 2, [...A, ...A], legWeights),
    { beat: barStart(27), pose: POSES.mendil },
  ],
};
