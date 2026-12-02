import type { Theme } from '../ui/theme';
import { L } from '../pose/landmarks';

/**
 * A pose is described by the direction of each limb segment, in degrees,
 * in *mirrored screen space* (what the player sees):
 *   0 = pointing screen-right, 90 = down, 180 = screen-left, -90 = up.
 * "l*" segments are the player's own left side, which appears on the
 * left of the mirrored screen.
 */
export const SEGMENTS = [
  'lUpperArm',
  'lForearm',
  'rUpperArm',
  'rForearm',
  'lThigh',
  'lShin',
  'rThigh',
  'rShin',
] as const;

export type Segment = (typeof SEGMENTS)[number];
export type PoseAngles = Partial<Record<Segment, number>>;
export type FullPose = Record<Segment, number>;

/** Landmark pairs (from → to) that define each segment. */
export const SEGMENT_JOINTS: Record<Segment, [number, number]> = {
  lUpperArm: [L.leftShoulder, L.leftElbow],
  lForearm: [L.leftElbow, L.leftWrist],
  rUpperArm: [L.rightShoulder, L.rightElbow],
  rForearm: [L.rightElbow, L.rightWrist],
  lThigh: [L.leftHip, L.leftKnee],
  lShin: [L.leftKnee, L.leftAnkle],
  rThigh: [L.rightHip, L.rightKnee],
  rShin: [L.rightKnee, L.rightAnkle],
};

/** Legs track less reliably than arms, so they count less by default. */
export const DEFAULT_WEIGHTS: FullPose = {
  lUpperArm: 1,
  lForearm: 1,
  rUpperArm: 1,
  rForearm: 1,
  lThigh: 0.5,
  lShin: 0.5,
  rThigh: 0.5,
  rShin: 0.5,
};

export interface Move {
  /** Beat (from song start, 0-based) on which the pose should be hit. */
  beat: number;
  /** Only the segments listed here are scored. */
  pose: PoseAngles;
  weights?: Partial<FullPose>;
}

export interface Chord {
  /** MIDI note of the bass root. */
  bass: number;
  /** MIDI notes of the chord voicing. */
  notes: number[];
}

export interface SongSection {
  bars: number;
  click?: boolean;
  kick?: boolean;
  clap?: boolean;
  hats?: boolean;
  bass?: boolean;
  pad?: boolean;
  stabs?: boolean;
  arp?: boolean;
  /** Folk drum (davul): deep "düm" on the beat, "tek" stick hits between. */
  davul?: boolean;
  /** Reedy lead (zurna-like) playing the song's melody. */
  zurna?: boolean;
}

/** Music is generated in the browser from this spec, so there are no licensing issues. */
export interface SongSpec {
  progression: Chord[];
  sections: SongSection[];
  /** Adds a final one-bar hit after the last section. */
  endHit: boolean;
  /** Melody as MIDI notes per eighth note (0 = rest); loops over the song's bars. */
  melody?: number[];
}

export interface Routine {
  id: string;
  title: { en: string; tr: string };
  /** 1 = easy, 2 = medium, 3 = hard (shown on the routine card). */
  level: 1 | 2 | 3;
  bpm: number;
  beatsPerBar: number;
  /** Beats of count-in before the music proper starts. */
  countInBeats: number;
  theme: Theme;
  song: SongSpec;
  moves: Move[];
  credits: string;
  /** Made in the Routine Studio and saved on this device. */
  custom?: boolean;
  /** Dance-along: played over a YouTube video instead of generated music. */
  youtube?: YouTubeLink;
}

export interface YouTubeLink {
  videoId: string;
  /** Song time = video time − offset (aligns the routine's beats with the video). */
  offset: number;
  /** Video time to start playing from (skips long intros). */
  start: number;
}

export function routineBeats(r: Routine): number {
  const bars = r.song.sections.reduce((sum, s) => sum + s.bars, 0) + (r.song.endHit ? 1 : 0);
  return bars * r.beatsPerBar;
}
