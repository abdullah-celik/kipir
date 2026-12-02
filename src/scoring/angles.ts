import { VISIBLE, type Pose } from '../pose/landmarks';
import { norm } from '../routine/poses';
import { DEFAULT_WEIGHTS, SEGMENT_JOINTS, SEGMENTS, type Move, type PoseAngles } from '../routine/types';
import { TOLERANCE, type Tolerance } from './difficulty';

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

/** 0..1 credit for one limb that is `diff` degrees off. */
export function segmentScore(diff: number, tol: Tolerance): number {
  const d = Math.abs(diff);
  return d <= tol.full ? 1 : d >= tol.zero ? 0 : 1 - (d - tol.full) / (tol.zero - tol.full);
}

/** 0..1 similarity between the player's angles and a move's target pose. */
export function matchScore(player: PoseAngles, move: Move, tol: Tolerance = TOLERANCE.normal): number {
  let total = 0;
  let weightSum = 0;
  for (const [seg, target] of Object.entries(move.pose) as [keyof PoseAngles, number][]) {
    const w = move.weights?.[seg] ?? DEFAULT_WEIGHTS[seg];
    weightSum += w;
    const actual = player[seg];
    if (actual === undefined) continue; // not visible: no credit
    total += w * segmentScore(norm(actual - target), tol);
  }
  return weightSum > 0 ? total / weightSum : 0;
}
