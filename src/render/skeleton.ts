import { VISIBLE, L, type Pose } from '../pose/landmarks';
import { POSE_CONNECTIONS } from '../pose/tracker';

// Skip face-mesh lines (indices 0-10) and finger/toe details for a cleaner look.
const BODY_CONNECTIONS = POSE_CONNECTIONS.filter(
  ({ start, end }) =>
    start >= 11 &&
    end >= 11 &&
    ![17, 18, 19, 20, 21, 22].includes(start) &&
    ![17, 18, 19, 20, 21, 22].includes(end),
);

export interface SkeletonStyle {
  color: string;
  glow: string;
  lineWidth: number;
}

/** Draws the camera frame mirrored (like a dance-studio mirror). */
export function drawMirroredVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dim: number,
): void {
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, width, height);
  ctx.restore();
  if (dim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${dim})`;
    ctx.fillRect(0, 0, width, height);
  }
}

/** Draws a neon skeleton for one pose (landmarks in camera space, drawn mirrored). */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  style: SkeletonStyle,
): void {
  const { width, height } = ctx.canvas;
  const px = (i: number) => (1 - pose[i].x) * width;
  const py = (i: number) => pose[i].y * height;
  const scale = Math.min(width, height) / 720;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.color;
  ctx.shadowColor = style.glow;
  ctx.shadowBlur = 18 * scale;
  ctx.lineWidth = style.lineWidth * scale;

  ctx.beginPath();
  for (const { start, end } of BODY_CONNECTIONS) {
    if (pose[start].visibility < VISIBLE || pose[end].visibility < VISIBLE) continue;
    ctx.moveTo(px(start), py(start));
    ctx.lineTo(px(end), py(end));
  }
  ctx.stroke();

  // Joints
  for (let i = 11; i < pose.length; i++) {
    if (i >= 17 && i <= 22) continue;
    if (pose[i].visibility < VISIBLE) continue;
    ctx.beginPath();
    ctx.arc(px(i), py(i), style.lineWidth * 0.75 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head: circle sized from shoulder width
  const nose = pose[L.nose];
  if (nose.visibility >= VISIBLE) {
    const shoulderW = Math.abs(px(L.leftShoulder) - px(L.rightShoulder));
    ctx.beginPath();
    ctx.arc(px(L.nose), py(L.nose), Math.max(shoulderW * 0.35, 10 * scale), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Small label above a player's head ("P1" / "P2"). */
export function drawPlayerLabel(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  label: string,
  color: string,
): void {
  const { width, height } = ctx.canvas;
  const nose = pose[L.nose];
  if (nose.visibility < VISIBLE) return;
  const scale = Math.min(width, height) / 720;
  ctx.save();
  ctx.font = `700 ${Math.round(28 * scale)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 12 * scale;
  ctx.fillText(label, (1 - nose.x) * width, nose.y * height - 70 * scale);
  ctx.restore();
}
