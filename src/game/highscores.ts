import type { Difficulty } from '../scoring/difficulty';
import { loadPref, savePref } from '../ui/prefs';

export interface Best {
  score: number;
  stars: number;
  date: string;
}

const key = (routineId: string, difficulty: Difficulty) => `best:${routineId}:${difficulty}`;

/** Best result on this device for a routine at a difficulty (null if none). */
export function getBest(routineId: string, difficulty: Difficulty): Best | null {
  const raw = loadPref(key(routineId, difficulty));
  if (!raw) return null;
  try {
    const b = JSON.parse(raw) as Best;
    return typeof b.score === 'number' ? b : null;
  } catch {
    return null;
  }
}

/** Saves the result if it beats the stored best. Returns true for a new best. */
export function recordScore(
  routineId: string,
  difficulty: Difficulty,
  score: number,
  stars: number,
): boolean {
  const prev = getBest(routineId, difficulty);
  if (score <= 0 || (prev && prev.score >= score)) return false;
  savePref(
    key(routineId, difficulty),
    JSON.stringify({ score, stars, date: new Date().toISOString().slice(0, 10) }),
  );
  return true;
}
