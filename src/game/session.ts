import type { Pose } from '../pose/landmarks';
import type { Move, PoseAngles, Routine } from '../routine/types';
import { coachPoseAt } from '../render/coach';
import { matchScore, poseToAngles } from '../scoring/angles';
import type { Tolerance } from '../scoring/difficulty';
import { Judge, type Rating } from '../scoring/judge';

export interface Popup {
  player: number;
  rating: Rating;
  t0: number;
}

export const POPUP_MS = 800;

/**
 * For each move: the time (s, relative to its beat) at which the coach itself
 * first reaches its best match. The coach glides in early so players can
 * follow, so timing is measured against this rather than the raw beat.
 */
function coachReference(routine: Routine, tol: Tolerance): number[] {
  const spb = 60 / routine.bpm;
  return routine.moves.map((move) => {
    const mt = move.beat * spb;
    // Search a bit before the window too: the coach may arrive before it opens.
    const from = -tol.early - 0.5;
    let best = -1;
    let at = 0;
    for (let d = from; d <= tol.late; d += 0.01) {
      const s = matchScore(coachPoseAt(routine, (mt + d) / spb), move, tol);
      if (s > best + 1e-6) {
        best = s;
        at = d;
      }
    }
    // Pose already held from the previous move: no clear arrival to time.
    return at <= from + 0.011 ? NaN : at;
  });
}

/** Anything that tells the song position: generated music or a YouTube video. */
export interface SongClock {
  time(): number;
  stop(): void;
}

export interface SessionSettings {
  tolerance: Tolerance;
  /** Shifts judging later to compensate for camera/processing lag. */
  offsetMs: number;
}

/** One play-through of a routine by 1 or 2 players. */
export class GameSession {
  readonly routine: Routine;
  readonly judges: Judge[];
  readonly popups: Popup[] = [];
  readonly settings: SessionSettings;
  /** FPS readings taken during play, for the playtest report. */
  readonly fps: number[] = [];
  /** Latest angles per player (null when not detected). */
  angles: (PoseAngles | null)[] = [];
  finished = false;
  /** When the session started (performance.now), to ignore the clock's first moments. */
  readonly startedAt = performance.now();

  private readonly song: SongClock;
  private readonly secPerBeat: number;
  private readonly endTime: number;

  constructor(routine: Routine, players: number, song: SongClock, settings: SessionSettings) {
    this.routine = routine;
    this.song = song;
    this.settings = settings;
    this.secPerBeat = 60 / routine.bpm;
    const reference = coachReference(routine, settings.tolerance);
    this.judges = Array.from(
      { length: players },
      () => new Judge(routine.moves, routine.bpm, settings.tolerance, reference),
    );
    const lastBeat = routine.moves[routine.moves.length - 1].beat;
    this.endTime = lastBeat * this.secPerBeat + 1.5;
  }

  get time(): number {
    return this.song.time();
  }

  /** Song time used for judging (offset-corrected). */
  get judgeTime(): number {
    return this.time - this.settings.offsetMs / 1000;
  }

  get beat(): number {
    return this.time / this.secPerBeat;
  }

  get progress(): number {
    return Math.min(1, Math.max(0, this.time / this.endTime));
  }

  /** The move players should be heading for (for limb feedback), if it's close. */
  targetMove(withinBeats = 1.5): Move | null {
    const jt = this.judgeTime;
    const m = this.routine.moves.find(
      (mv) => mv.beat * this.secPerBeat + this.settings.tolerance.late >= jt,
    );
    if (!m) return null;
    return m.beat * this.secPerBeat - jt <= withinBeats * this.secPerBeat ? m : null;
  }

  /** Returns true on the frame the routine finishes. */
  update(nowMs: number, poses: Pose[], width: number, height: number): boolean {
    if (this.finished) return false;
    const t = this.judgeTime;
    this.angles = this.judges.map((_, i) => (poses[i] ? poseToAngles(poses[i], width, height) : null));
    this.judges.forEach((judge, i) => {
      for (const e of judge.update(t, this.angles[i])) {
        this.popups.push({ player: i, rating: e.rating, t0: nowMs });
      }
    });

    while (this.popups.length && nowMs - this.popups[0].t0 > POPUP_MS) this.popups.shift();

    if (this.time >= this.endTime) {
      this.judges.forEach((j) => j.finishAll());
      this.finished = true;
      return true;
    }
    return false;
  }

  stop(): void {
    this.song.stop();
  }
}
