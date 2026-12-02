import { mirrorPose, norm } from '../routine/poses';
import { FIRST_MOVE_BEAT, type RoutineFile } from '../routine/file';
import { SEGMENTS, type Move, type PoseAngles, type Segment } from '../routine/types';
import type { Frame } from './extract';

export interface BeatGrid {
  bpm: number;
  /** Video time (s) of the first move. */
  firstMove: number;
  /** Beats between moves. */
  every: 1 | 2 | 4;
  /** Last video time (s) to take moves from. */
  end: number;
  /**
   * false (default): the coach looks exactly like the video, and players
   * mirror it, as in a dance class. true: swap left and right.
   */
  swapSides: boolean;
  /** Score legs too (off by default: legs track less reliably). */
  legs: boolean;
}

export interface Candidate {
  /** Video time of this move. */
  t: number;
  /** Position in the beat grid (0, 1, 2, ...). */
  index: number;
  pose: PoseAngles;
  include: boolean;
}

const ARMS: Segment[] = ['lUpperArm', 'lForearm', 'rUpperArm', 'rForearm'];
const LEGS: Segment[] = ['lThigh', 'lShin', 'rThigh', 'rShin'];

/** Circular median-ish average: mean of angles unwrapped around the first. */
function averageAngle(values: number[]): number {
  const ref = values[0];
  const sum = values.reduce((acc, v) => acc + norm(v - ref), 0);
  return norm(ref + sum / values.length);
}

/** One candidate move per grid beat, from the frames around that moment. */
export function candidates(frames: Frame[], grid: BeatGrid, window = 0.08): Candidate[] {
  const out: Candidate[] = [];
  const step = (grid.every * 60) / grid.bpm;
  const segs = grid.legs ? [...ARMS, ...LEGS] : ARMS;
  for (let i = 0, t = grid.firstMove; t <= grid.end + 1e-6 && i < 600; i++, t = grid.firstMove + i * step) {
    let near = frames.filter((f) => Math.abs(f.t - t) <= window);
    if (!near.length) {
      // Sparse sampling (slow device / live capture): use the nearest frame if it's close.
      let best: Frame | null = null;
      for (const f of frames) if (!best || Math.abs(f.t - t) < Math.abs(best.t - t)) best = f;
      if (best && Math.abs(best.t - t) <= 0.25) near = [best];
    }
    const pose: PoseAngles = {};
    for (const s of segs) {
      const vals = near.map((f) => f.angles[s]).filter((v): v is number => v !== undefined);
      // Only keep limbs that were visible in most nearby frames.
      if (vals.length && vals.length >= near.length / 2) pose[s] = Math.round(averageAngle(vals));
    }
    const final = grid.swapSides ? pose : mirrorPose(pose);
    const armCount = ARMS.filter((s) => final[s] !== undefined).length;
    out.push({ t, index: i, pose: final, include: armCount >= 2 });
  }
  return out;
}

/** How much the body moves between frames (for the timeline). */
export function motionEnergy(frames: Frame[]): { t: number; e: number }[] {
  const out: { t: number; e: number }[] = [];
  for (let i = 1; i < frames.length; i++) {
    let e = 0;
    for (const s of SEGMENTS) {
      const a = frames[i].angles[s];
      const b = frames[i - 1].angles[s];
      if (a !== undefined && b !== undefined) e += Math.abs(norm(a - b));
    }
    out.push({ t: frames[i].t, e });
  }
  return out;
}

export interface RoutineMeta {
  id: string;
  title: { en: string; tr: string };
  level: 1 | 2 | 3;
  theme: RoutineFile['theme'];
  music: RoutineFile['music'];
  credits: string;
  source: NonNullable<RoutineFile['source']>;
}

/** Turns the chosen candidates into a routine file on the game's beat grid. */
export function buildRoutineFile(cands: Candidate[], grid: BeatGrid, meta: RoutineMeta): RoutineFile {
  const legWeights = grid.legs ? { lThigh: 0.8, lShin: 0.8, rThigh: 0.8, rShin: 0.8 } : undefined;
  const moves: Move[] = cands
    .filter((c) => c.include && Object.keys(c.pose).length > 0)
    .map((c) => ({
      // Skipped moves leave a gap, so the rest stay on the beat.
      beat: FIRST_MOVE_BEAT + c.index * grid.every,
      pose: c.pose,
      ...(legWeights && LEGS.some((s) => c.pose[s] !== undefined) ? { weights: legWeights } : {}),
    }));
  return {
    format: 'kipir-routine',
    version: 1,
    ...meta,
    bpm: Math.round(grid.bpm * 10) / 10,
    moves,
    createdAt: new Date().toISOString(),
  };
}

/** Tempo from tap times (ms): median interval of the last taps. */
export function tapTempo(taps: number[]): number | null {
  const recent = taps.slice(-9);
  if (recent.length < 4) return null;
  const gaps = recent.slice(1).map((t, i) => t - recent[i]).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  return median > 0 ? Math.round((60000 / median) * 10) / 10 : null;
}
