import type { Move, PoseAngles } from '../routine/types';
import { matchScore } from './angles';
import { TOLERANCE, type Tolerance } from './difficulty';

export type Rating = 'perfect' | 'great' | 'ok' | 'miss';
export const RATINGS: Rating[] = ['perfect', 'great', 'ok', 'miss'];

const THRESHOLDS: [Rating, number][] = [
  ['perfect', 0.85],
  ['great', 0.65],
  ['ok', 0.5],
];
const BASE_POINTS: Record<Rating, number> = { perfect: 100, great: 70, ok: 40, miss: 0 };

export interface JudgeEvent {
  moveIndex: number;
  rating: Rating;
  points: number;
  combo: number;
}

function rate(score: number): Rating {
  for (const [rating, min] of THRESHOLDS) if (score >= min) return rating;
  return 'miss';
}

/** Scores one player through a routine, move by move. */
export class Judge {
  score = 0;
  combo = 0;
  maxCombo = 0;
  counts: Record<Rating, number> = { perfect: 0, great: 0, ok: 0, miss: 0 };
  /** Live match (0..1) for the move currently in its window, for the debug overlay. */
  live = 0;
  /** Per hit move: seconds the player was behind (+) or ahead of (−) the coach. */
  readonly timing: number[] = [];

  private idx = 0;
  private best = 0;
  private bestT = 0;
  private bestAtOpen = false;
  private windowFrames = 0;
  private baseTotal = 0;
  private readonly moves: Move[];
  private readonly secPerBeat: number;
  private readonly tol: Tolerance;
  private readonly reference: number[];

  /**
   * `reference[i]`: seconds relative to move i's beat at which someone copying
   * the coach exactly would first hit the pose. Timing is measured against it.
   */
  constructor(moves: Move[], bpm: number, tol: Tolerance = TOLERANCE.normal, reference: number[] = []) {
    this.moves = moves;
    this.secPerBeat = 60 / bpm;
    this.tol = tol;
    this.reference = reference;
  }

  private moveTime(i: number): number {
    return this.moves[i].beat * this.secPerBeat;
  }

  /** Feed the (offset-corrected) song time and the player's angles (null if not detected). */
  update(t: number, angles: PoseAngles | null): JudgeEvent[] {
    const events: JudgeEvent[] = [];
    while (this.idx < this.moves.length) {
      const mt = this.moveTime(this.idx);
      if (t < mt - this.tol.early) break;
      if (t <= mt + this.tol.late) {
        this.live = angles ? matchScore(angles, this.moves[this.idx], this.tol) : 0;
        if (this.live > this.best) {
          this.best = this.live;
          this.bestT = t - mt;
          // Best already on the window's first frame: the player was there
          // before it opened, so the true arrival time is unknown.
          this.bestAtOpen = this.windowFrames === 0;
        }
        this.windowFrames++;
        break;
      }
      events.push(this.finalize());
    }
    return events;
  }

  /** Closes any moves still open (e.g. when the song ends). */
  finishAll(): JudgeEvent[] {
    const events: JudgeEvent[] = [];
    while (this.idx < this.moves.length) events.push(this.finalize());
    return events;
  }

  private finalize(): JudgeEvent {
    const rating = rate(this.best);
    const base = BASE_POINTS[rating];
    if (rating === 'miss') this.combo = 0;
    else {
      if (rating !== 'ok') this.combo++;
      const ref = this.reference[this.idx] ?? 0;
      // NaN reference = timing can't be measured for this move; skip it.
      if (!Number.isNaN(ref) && !this.bestAtOpen) this.timing.push(this.bestT - ref);
    }
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const points = Math.round(base * (1 + Math.min(this.combo, 20) * 0.025));
    this.score += points;
    this.baseTotal += base;
    this.counts[rating]++;
    const event = { moveIndex: this.idx, rating, points, combo: this.combo };
    this.idx++;
    this.best = 0;
    this.bestT = 0;
    this.bestAtOpen = false;
    this.windowFrames = 0;
    this.live = 0;
    return event;
  }

  /** 0..1: share of the best possible result (ignoring combo bonus). */
  get accuracy(): number {
    return this.moves.length ? this.baseTotal / (this.moves.length * 100) : 0;
  }

  /** 0–5 stars from accuracy. */
  get stars(): number {
    const a = this.accuracy;
    return a >= 0.9 ? 5 : a >= 0.75 ? 4 : a >= 0.6 ? 3 : a >= 0.4 ? 2 : a >= 0.2 ? 1 : 0;
  }

  /**
   * Median timing of hits in ms relative to the coach (positive = behind),
   * or null with too few hits to say. Mostly reaction time + camera lag.
   */
  get timingMs(): number | null {
    if (this.timing.length < 5) return null;
    const sorted = [...this.timing].sort((a, b) => a - b);
    return Math.round(sorted[Math.floor(sorted.length / 2)] * 1000);
  }
}
