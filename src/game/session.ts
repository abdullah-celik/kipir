import type { SongPlayer } from '../audio/player';
import type { Pose } from '../pose/landmarks';
import type { Routine } from '../routine/types';
import { poseToAngles } from '../scoring/angles';
import { Judge, type Rating } from '../scoring/judge';

export interface Popup {
  player: number;
  rating: Rating;
  t0: number;
}

export const POPUP_MS = 800;

/** One play-through of a routine by 1 or 2 players. */
export class GameSession {
  readonly routine: Routine;
  readonly judges: Judge[];
  readonly popups: Popup[] = [];
  finished = false;

  private readonly song: SongPlayer;
  private readonly secPerBeat: number;
  private readonly endTime: number;

  constructor(routine: Routine, players: number, song: SongPlayer) {
    this.routine = routine;
    this.song = song;
    this.secPerBeat = 60 / routine.bpm;
    this.judges = Array.from({ length: players }, () => new Judge(routine.moves, routine.bpm));
    const lastBeat = routine.moves[routine.moves.length - 1].beat;
    this.endTime = lastBeat * this.secPerBeat + 1.5;
  }

  get time(): number {
    return this.song.time();
  }

  get beat(): number {
    return this.time / this.secPerBeat;
  }

  get progress(): number {
    return Math.min(1, Math.max(0, this.time / this.endTime));
  }

  /** Returns true on the frame the routine finishes. */
  update(nowMs: number, poses: Pose[], width: number, height: number): boolean {
    if (this.finished) return false;
    const t = this.time;
    this.judges.forEach((judge, i) => {
      const pose = poses[i];
      const angles = pose ? poseToAngles(pose, width, height) : null;
      for (const e of judge.update(t, angles)) {
        this.popups.push({ player: i, rating: e.rating, t0: nowMs });
      }
    });

    while (this.popups.length && nowMs - this.popups[0].t0 > POPUP_MS) this.popups.shift();

    if (t >= this.endTime) {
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
