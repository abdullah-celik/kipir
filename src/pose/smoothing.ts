import type { Pose } from './landmarks';

/**
 * One Euro filter: low jitter when still, low lag when moving fast.
 * https://gery.casiez.net/1euro/
 */
class OneEuro {
  private x?: number;
  private dx = 0;
  private lastRaw = 0;
  private lastT = 0;
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  constructor(minCutoff: number, beta: number, dCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  filter(value: number, tMs: number): number {
    if (this.x === undefined) {
      this.x = value;
      this.lastRaw = value;
      this.lastT = tMs;
      return value;
    }
    const dt = Math.max((tMs - this.lastT) / 1000, 1e-3);
    this.lastT = tMs;

    const rawDx = (value - this.lastRaw) / dt;
    this.lastRaw = value;
    this.dx = lerp(this.dx, rawDx, alpha(dt, this.dCutoff));

    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x = lerp(this.x, value, alpha(dt, cutoff));
    return this.x;
  }
}

function alpha(dt: number, cutoff: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

function lerp(from: number, to: number, a: number): number {
  return from + a * (to - from);
}

/** Smooths every landmark of one person. */
export class PoseSmoother {
  private filters: OneEuro[][] = [];
  private readonly minCutoff: number;
  private readonly beta: number;

  constructor(minCutoff = 1.5, beta = 0.8) {
    this.minCutoff = minCutoff;
    this.beta = beta;
  }

  smooth(pose: Pose, tMs: number): Pose {
    return pose.map((p, i) => {
      const f = (this.filters[i] ??= [
        new OneEuro(this.minCutoff, this.beta),
        new OneEuro(this.minCutoff, this.beta),
        new OneEuro(this.minCutoff, this.beta),
      ]);
      return {
        x: f[0].filter(p.x, tMs),
        y: f[1].filter(p.y, tMs),
        z: f[2].filter(p.z, tMs),
        visibility: p.visibility,
      };
    });
  }

  reset(): void {
    this.filters = [];
  }
}
