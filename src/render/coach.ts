import { NEUTRAL, norm } from '../routine/poses';
import { SEGMENTS, type FullPose, type PoseAngles, type Routine } from '../routine/types';

export interface FigureStyle {
  color: string;
  glow: string;
  lineWidth: number;
}

export function fullPose(p: PoseAngles): FullPose {
  return { ...NEUTRAL, ...p };
}

function lerpPose(a: FullPose, b: FullPose, e: number): FullPose {
  const out = {} as FullPose;
  for (const s of SEGMENTS) out[s] = a[s] + norm(b[s] - a[s]) * e;
  return out;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (x: number) => x * x * (3 - 2 * x);

/**
 * Coach pose at a (fractional) beat: holds the previous move briefly, then
 * glides into the next one, arriving a little before its beat so players
 * can see where to go.
 */
export function coachPoseAt(r: Routine, beat: number): FullPose {
  const { moves } = r;
  const i = moves.findIndex((m) => m.beat >= beat);
  if (i === -1) return fullPose(moves[moves.length - 1].pose);
  const next = moves[i];
  const prevBeat = i > 0 ? moves[i - 1].beat : next.beat - 2;
  const prevPose = i > 0 ? fullPose(moves[i - 1].pose) : NEUTRAL;
  if (beat < prevBeat) return NEUTRAL;
  const p = (beat - prevBeat) / (next.beat - prevBeat);
  return lerpPose(prevPose, fullPose(next.pose), smoothstep(clamp01((p - 0.3) / 0.6)));
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Draws a stick figure from segment angles. (cx, neckY) is the point between
 * the shoulders; u is the body unit (shoulder width).
 */
export function drawFigure(
  ctx: CanvasRenderingContext2D,
  pose: FullPose,
  cx: number,
  neckY: number,
  u: number,
  style: FigureStyle,
): void {
  type P = { x: number; y: number };
  const from = (o: P, angle: number, len: number): P => ({
    x: o.x + Math.cos(rad(angle)) * len * u,
    y: o.y + Math.sin(rad(angle)) * len * u,
  });

  const lS = { x: cx - 0.5 * u, y: neckY };
  const rS = { x: cx + 0.5 * u, y: neckY };
  const lH = { x: cx - 0.3 * u, y: neckY + 1.5 * u };
  const rH = { x: cx + 0.3 * u, y: neckY + 1.5 * u };
  const lE = from(lS, pose.lUpperArm, 0.75);
  const lW = from(lE, pose.lForearm, 0.7);
  const rE = from(rS, pose.rUpperArm, 0.75);
  const rW = from(rE, pose.rForearm, 0.7);
  const lK = from(lH, pose.lThigh, 1);
  const lA = from(lK, pose.lShin, 1);
  const rK = from(rH, pose.rThigh, 1);
  const rA = from(rK, pose.rShin, 1);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.color;
  ctx.shadowColor = style.glow;
  ctx.shadowBlur = style.lineWidth * 2;
  ctx.lineWidth = style.lineWidth;

  const path = (...pts: P[]) => {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  };
  ctx.beginPath();
  path(lW, lE, lS, rS, rE, rW);
  path(lS, lH, rH, rS);
  path(lH, lK, lA);
  path(rH, rK, rA);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, neckY - 0.55 * u, 0.35 * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export interface CoachColors {
  coach: string;
  coachGlow: string;
  muted: string;
  accent: string;
}

export interface Ghost {
  /** The player's limb angles (missing limbs are filled in as relaxed). */
  angles: PoseAngles;
  color: string;
}

/**
 * Big dancing coach on top, the next three moves underneath. "Ghosts" are
 * the players' own poses drawn on the same body, so on a small screen you
 * can compare yourself to the coach at a glance.
 */
export function drawCoachPanel(
  ctx: CanvasRenderingContext2D,
  routine: Routine,
  beat: number,
  colors: CoachColors,
  ghosts: Ghost[] = [],
): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);

  // Coach (with player ghosts behind it). Leave room at the top for the score
  // HUD when this is the big view, and at the bottom for the upcoming strip.
  const big = w > 400;
  const topPad = big ? h * 0.13 : h * 0.02;
  const figH = h * 0.76 - topPad;
  const u = Math.min(figH / 5.3, w / 4.2);
  const bob = beat >= 0 ? 0.06 * u * (0.5 - 0.5 * Math.cos(2 * Math.PI * beat)) : 0;
  const neckY = topPad + 1.5 * u + bob;
  const lineWidth = Math.max(3, u * 0.18);
  for (const g of ghosts) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    drawFigure(ctx, fullPose(g.angles), w / 2, neckY, u, {
      color: g.color,
      glow: 'transparent',
      lineWidth: lineWidth * 0.8,
    });
    ctx.restore();
  }
  drawFigure(ctx, coachPoseAt(routine, beat), w / 2, neckY, u, {
    color: colors.coach,
    glow: colors.coachGlow,
    lineWidth,
  });

  drawUpcoming(ctx, routine, beat, colors, 0, h * 0.76, w, h * 0.22);
}

/**
 * Dance-along mode: the YouTube video is the coach, so only a compact
 * "next moves" box is drawn (bottom-right), keeping the dancer visible.
 */
export function drawUpcomingOverlay(
  ctx: CanvasRenderingContext2D,
  routine: Routine,
  beat: number,
  colors: CoachColors,
): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  const boxW = Math.min(w * 0.42, h * 0.9);
  const boxH = boxW * 0.45;
  // Bottom-right: the camera box sits top-right, the scores top-left.
  const x = w - boxW - w * 0.02;
  const y = h - boxH - h * 0.14;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, boxH * 0.12);
  ctx.fill();
  ctx.restore();
  drawUpcoming(ctx, routine, beat, colors, x, y + boxH * 0.04, boxW, boxH * 0.92);
}

/** The next three moves in a row, with an approach ring on the next one. */
function drawUpcoming(
  ctx: CanvasRenderingContext2D,
  routine: Routine,
  beat: number,
  colors: CoachColors,
  x0: number,
  stripY: number,
  stripW: number,
  stripH: number,
): void {
  const upcoming = routine.moves.filter((m) => m.beat >= beat - 0.25).slice(0, 3);
  const slotW = stripW / 3;
  const su = Math.min(stripH / 5.4, slotW / 4.2) * 0.9;
  upcoming.forEach((m, i) => {
    const cx = x0 + slotW * i + slotW / 2;
    const isNext = i === 0;
    ctx.save();
    ctx.globalAlpha = isNext ? 1 : 0.55;
    drawFigure(ctx, fullPose(m.pose), cx, stripY + 1.55 * su, su, {
      color: isNext ? colors.accent : colors.muted,
      glow: isNext ? colors.accent : 'transparent',
      lineWidth: Math.max(2, su * 0.2),
    });
    ctx.restore();

    if (isNext) {
      // Approach ring: shrinks onto the figure as the beat arrives.
      const beatsLeft = Math.max(0, m.beat - beat);
      const t = Math.min(1, beatsLeft / 2);
      const r = stripH * (0.42 + 0.5 * t);
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.globalAlpha = 1 - t * 0.6;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, stripY + stripH / 2, Math.min(r, slotW * 0.5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  });
}
