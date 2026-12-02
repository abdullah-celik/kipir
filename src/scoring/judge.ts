import type { Move, PoseAngles } from '../routine/types';
import { matchScore } from './angles';

export type Rating = 'perfect' | 'great' | 'ok' | 'miss';
export const RATINGS: Rating[] = ['perfect', 'great', 'ok', 'miss'];

/** Seconds before / after the beat in which a pose counts. */
export const EARLY = 0.25;
export const LATE = 0.35;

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

  private idx = 0;
  private best = 0;
  private baseTotal = 0;
  private readonly moves: Move[];
  private readonly secPerBeat: number;

  constructor(moves: Move[], bpm: number) {
    this.moves = moves;
    this.secPerBeat = 60 / bpm;
  }

  private moveTime(i: number): number {
    return this.moves[i].beat * this.secPerBeat;
  }

  /** Feed the current song time and the player's angles (null if not detected). */
  update(t: number, angles: PoseAngles | null): JudgeEvent[] {
    const events: JudgeEvent[] = [];
    while (this.idx < this.moves.length) {
      const mt = this.moveTime(this.idx);
      if (t < mt - EARLY) break;
      if (t <= mt + LATE) {
        if (angles) this.best = Math.max(this.best, matchScore(angles, this.moves[this.idx]));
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
    else if (rating !== 'ok') this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const points = Math.round(base * (1 + Math.min(this.combo, 20) * 0.025));
    this.score += points;
    this.baseTotal += base;
    this.counts[rating]++;
    const event = { moveIndex: this.idx, rating, points, combo: this.combo };
    this.idx++;
    this.best = 0;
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
}
