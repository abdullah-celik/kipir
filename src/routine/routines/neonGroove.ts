import { POSES, type PoseName } from '../poses';
import { LEGS_FULL, barStart, sequence } from '../build';
import type { Routine } from '../types';

// C minor: Cm – Ab – Eb – Bb
const PROGRESSION = [
  { bass: 36, notes: [60, 63, 67] },
  { bass: 32, notes: [60, 63, 68] },
  { bass: 39, notes: [58, 63, 67] },
  { bass: 34, notes: [58, 62, 65] },
];

const A: PoseName[] = [
  'handsOnHips', 'lungeLeft', 'handsOnHips', 'lungeRight',
  'Y', 'flex', 'clapUp', 'T',
];
const B: PoseName[] = [
  'pointUpLeft', 'pointUpRight', 'leftArmUp', 'rightArmUp',
  'lungeLeft', 'lungeRight', 'clapUp', 'Y',
];

const legWeights = (name: PoseName) => (name.startsWith('lunge') ? LEGS_FULL : undefined);

// Bars: 1 count-in, 4 intro, 8 A, 8 B, 8 A, 8 B, end hit.
export const neonGroove: Routine = {
  id: 'neon-groove',
  title: { en: 'Neon Groove', tr: 'Neon Groove' },
  level: 3,
  bpm: 124,
  beatsPerBar: 4,
  countInBeats: 4,
  theme: 'neon',
  credits: 'Choreography and music: Kıpır (generated in the browser)',
  song: {
    progression: PROGRESSION,
    endHit: true,
    sections: [
      { bars: 1, click: true },
      { bars: 4, kick: true, hats: true, pad: true, arp: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, stabs: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, arp: true, stabs: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, stabs: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, arp: true, stabs: true },
    ],
  },
  moves: [
    ...sequence(barStart(1) + 4, 4, ['T', 'Y', 'flex']),
    ...sequence(barStart(5), 2, [...A, ...A], legWeights),
    ...sequence(barStart(13), 2, [...B, ...B], legWeights),
    ...sequence(barStart(21), 2, [...A, ...A], legWeights),
    ...sequence(barStart(29), 2, [...B, ...B], legWeights),
    { beat: barStart(37), pose: POSES.Y },
  ],
};
