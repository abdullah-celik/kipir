import { POSES, type PoseName } from './poses';
import type { FullPose, Move } from './types';

/** Moves `every` beats apart from `startBeat`, one per pose name. */
export function sequence(
  startBeat: number,
  every: number,
  names: PoseName[],
  weights?: (name: PoseName) => Partial<FullPose> | undefined,
): Move[] {
  return names.map((name, i) => ({
    beat: startBeat + i * every,
    pose: POSES[name],
    weights: weights?.(name),
  }));
}

/** Beat at which a bar starts (bars counted from 0, including the count-in bar). */
export const barStart = (bar: number, beatsPerBar = 4) => bar * beatsPerBar;

export const LEGS_FULL: Partial<FullPose> = { lThigh: 1, lShin: 1, rThigh: 1, rShin: 1 };
