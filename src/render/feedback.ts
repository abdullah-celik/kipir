import { VISIBLE, type Pose } from '../pose/landmarks';
import { norm } from '../routine/poses';
import { SEGMENT_JOINTS, type Move, type PoseAngles, type Segment } from '../routine/types';
import { segmentScore } from '../scoring/angles';
import type { Tolerance } from '../scoring/difficulty';

export interface FeedbackColors {
  good: string;
  close: string;
  off: string;
}

/**
 * Colours each scored limb of the player by how close it is to the target:
 * green = right, yellow = almost, red = wrong. Helps players see *what* to fix.
 */
export function drawLimbFeedback(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  angles: PoseAngles,
  move: Move,
  tol: Tolerance,
  colors: FeedbackColors,
): void {
  const { width, height } = ctx.canvas;
  const scale = Math.min(width, height) / 720;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 16 * scale;
  ctx.globalAlpha = 0.8;
  for (const [seg, target] of Object.entries(move.pose) as [Segment, number][]) {
    const [a, b] = SEGMENT_JOINTS[seg];
    const p = pose[a];
    const q = pose[b];
    if (!p || !q || p.visibility < VISIBLE || q.visibility < VISIBLE) continue;
    const actual = angles[seg];
    const s = actual === undefined ? 0 : segmentScore(norm(actual - target), tol);
    ctx.strokeStyle = s >= 0.85 ? colors.good : s >= 0.4 ? colors.close : colors.off;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 14 * scale;
    ctx.beginPath();
    ctx.moveTo((1 - p.x) * width, p.y * height);
    ctx.lineTo((1 - q.x) * width, q.y * height);
    ctx.stroke();
  }
  ctx.restore();
}
