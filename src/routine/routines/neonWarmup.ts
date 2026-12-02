import { POSES, type PoseName } from '../poses';
import type { Move, Routine } from '../types';

// A minor: Am – F – C – G
const PROGRESSION = [
  { bass: 33, notes: [57, 60, 64] },
  { bass: 29, notes: [57, 60, 65] },
  { bass: 36, notes: [55, 60, 64] },
  { bass: 31, notes: [55, 59, 62] },
];

const BEATS_PER_BAR = 4;
const LEG_WEIGHTS = { lThigh: 1, lShin: 1, rThigh: 1, rShin: 1 };

function moves(startBeat: number, every: number, names: PoseName[]): Move[] {
  return names.map((name, i) => ({
    beat: startBeat + i * every,
    pose: POSES[name],
    weights: name.startsWith('lunge') ? LEG_WEIGHTS : undefined,
  }));
}

const A: PoseName[] = [
  'pointUpRight', 'pointUpLeft', 'pointUpRight', 'pointUpLeft',
  'flex', 'T', 'flex', 'Y',
];
const B: PoseName[] = [
  'leftArmUp', 'rightArmUp', 'leftArmUp', 'rightArmUp',
  'clapUp', 'lungeLeft', 'clapUp', 'lungeRight',
];

// Bar layout: 1 count-in, 4 intro, 8 A, 8 B, 8 A, 8 B, then the end hit.
const INTRO = 1 * BEATS_PER_BAR;
const A1 = INTRO + 4 * BEATS_PER_BAR;
const B1 = A1 + 8 * BEATS_PER_BAR;
const A2 = B1 + 8 * BEATS_PER_BAR;
const B2 = A2 + 8 * BEATS_PER_BAR;
const END = B2 + 8 * BEATS_PER_BAR;

export const neonWarmup: Routine = {
  id: 'neon-warmup',
  title: { en: 'Neon Warm-up', tr: 'Neon Isınma' },
  level: 1,
  bpm: 112,
  beatsPerBar: BEATS_PER_BAR,
  countInBeats: BEATS_PER_BAR,
  theme: 'neon',
  credits: 'Choreography and music: Kıpır (generated in the browser)',
  song: {
    progression: PROGRESSION,
    endHit: true,
    sections: [
      { bars: 1, click: true },
      { bars: 4, kick: true, hats: true, pad: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, stabs: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, arp: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, stabs: true },
      { bars: 8, kick: true, clap: true, hats: true, bass: true, pad: true, arp: true, stabs: true },
    ],
  },
  moves: [
    ...moves(INTRO + 4, 4, ['T', 'Y', 'T']),
    ...moves(A1, 2, [...A, ...A]),
    ...moves(B1, 2, [...B, ...B]),
    ...moves(A2, 2, [...A, ...A]),
    ...moves(B2, 2, [...B, ...B]),
    { beat: END, pose: POSES.Y },
  ],
};
