export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

export interface Tolerance {
  /** Full credit for a limb within this many degrees of the target. */
  full: number;
  /** No credit beyond this many degrees. */
  zero: number;
  /** Seconds before / after the beat in which a pose counts. */
  early: number;
  late: number;
}

export const TOLERANCE: Record<Difficulty, Tolerance> = {
  easy: { full: 30, zero: 85, early: 0.3, late: 0.45 },
  normal: { full: 20, zero: 70, early: 0.25, late: 0.35 },
  hard: { full: 12, zero: 55, early: 0.2, late: 0.28 },
};

export function parseDifficulty(v: string | null): Difficulty {
  return v === 'easy' || v === 'hard' ? v : 'normal';
}
