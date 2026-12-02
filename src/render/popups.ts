import { L, VISIBLE, type Pose } from '../pose/landmarks';
import { POPUP_MS, type Popup } from '../game/session';
import type { Rating } from '../scoring/judge';

/** Rating text that pops up above each player's head and floats away. */
export function drawPopups(
  ctx: CanvasRenderingContext2D,
  popups: Popup[],
  poses: Pose[],
  players: number,
  now: number,
  label: (r: Rating) => string,
  color: (r: Rating) => string,
): void {
  const { width, height } = ctx.canvas;
  const scale = Math.min(width, height) / 720;

  for (const p of popups) {
    const age = (now - p.t0) / POPUP_MS;
    if (age < 0 || age > 1) continue;

    const pose = poses[p.player];
    const nose = pose?.[L.nose];
    let x: number;
    let y: number;
    if (nose && nose.visibility >= VISIBLE) {
      x = (1 - nose.x) * width;
      y = nose.y * height - 110 * scale;
    } else {
      // No head to anchor to (e.g. drawn on the coach view): put ratings
      // beside the coach, on each player's side.
      x = (players === 1 ? 0.2 : p.player === 0 ? 0.18 : 0.82) * width;
      y = height * 0.42;
    }
    y -= age * 50 * scale;

    const pop = 1 + 0.35 * Math.max(0, 1 - age * 6);
    const c = color(p.rating);
    ctx.save();
    ctx.globalAlpha = 1 - age * age;
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.font = `900 ${Math.round(44 * scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6 * scale;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(label(p.rating), 0, 0);
    ctx.fillStyle = c;
    ctx.shadowColor = c;
    ctx.shadowBlur = 20 * scale;
    ctx.fillText(label(p.rating), 0, 0);
    ctx.restore();
  }
}
