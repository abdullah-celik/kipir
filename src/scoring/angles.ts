import { VISIBLE, type Pose } from '../pose/landmarks';
import { norm } from '../routine/poses';
import { DEFAULT_WEIGHTS, SEGMENT_JOINTS, SEGMENTS, type Move, type PoseAngles } from '../routine/types';

/**
 * Converts tracked landmarks to segment angles in mirrored screen space.
 * Uses pixel units so the camera's aspect ratio doesn't skew the angles.
 */
export function poseToAngles(pose: Pose, width: number, height: number): PoseAngles {
  const out: PoseAngles = {};
  for (const seg of SEGMENTS) {
    const [a, b] = SEGMENT_JOINTS[seg];
    const p = pose[a];
    const q = pose[b];
    if (!p || !q || p.visibility < VISIBLE || q.visibility < VISIBLE) continue;
    // Mirror x so the player's left side is on the left of the screen.
    const dx = (p.x - q.x) * width;
    const dy = (q.y - p.y) * height;
    out[seg] = (Math.atan2(dy, dx) * 180) / Math.PI;
  }
  return out;
}

/** Full credit within FULL degrees, none beyond ZERO degrees, linear between. */
const FULL = 20;
const ZERO = 70;

/** 0..1 similarity between the player's angles and a move's target pose. */
export function matchScore(player: PoseAngles, move: Move): number {
  let total = 0;
  let weightSum = 0;
  for (const [seg, target] of Object.entries(move.pose) as [keyof PoseAngles, number][]) {
    const w = move.weights?.[seg] ?? DEFAULT_WEIGHTS[seg];
    weightSum += w;
    const actual = player[seg];
    if (actual === undefined) continue; // not visible: no credit
    const diff = Math.abs(norm(actual - target));
    const s = diff <= FULL ? 1 : diff >= ZERO ? 0 : 1 - (diff - FULL) / (ZERO - FULL);
    total += w * s;
  }
  return weightSum > 0 ? total / weightSum : 0;
}
