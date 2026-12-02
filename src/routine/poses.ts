import type { FullPose, PoseAngles, Segment } from './types';

/** Wraps an angle to (-180, 180]. */
export function norm(a: number): number {
  return ((((a + 180) % 360) + 360) % 360) - 180;
}

const SWAP: Record<Segment, Segment> = {
  lUpperArm: 'rUpperArm',
  rUpperArm: 'lUpperArm',
  lForearm: 'rForearm',
  rForearm: 'lForearm',
  lThigh: 'rThigh',
  rThigh: 'lThigh',
  lShin: 'rShin',
  rShin: 'lShin',
};

/** Left/right mirror of a pose (e.g. "point up right" → "point up left"). */
export function mirrorPose(p: PoseAngles): PoseAngles {
  const out: PoseAngles = {};
  for (const [seg, angle] of Object.entries(p) as [Segment, number][]) {
    out[SWAP[seg]] = norm(180 - angle);
  }
  return out;
}

/** Standing relaxed: arms hanging slightly out, legs straight. */
export const NEUTRAL: FullPose = {
  lUpperArm: 100,
  lForearm: 95,
  rUpperArm: 80,
  rForearm: 85,
  lThigh: 95,
  lShin: 92,
  rThigh: 85,
  rShin: 88,
};

const T_ARMS: PoseAngles = { lUpperArm: 180, lForearm: 180, rUpperArm: 0, rForearm: 0 };

const POINT_UP_RIGHT: PoseAngles = {
  rUpperArm: -50,
  rForearm: -50,
  // left hand on hip
  lUpperArm: 130,
  lForearm: 40,
};

// Only the raised arm is scored; the other arm is free (the coach shows it relaxed).
const LEFT_ARM_UP: PoseAngles = { lUpperArm: -90, lForearm: -90 };

const LUNGE_LEFT: PoseAngles = {
  ...T_ARMS,
  lThigh: 130,
  lShin: 92,
  rThigh: 70,
  rShin: 70,
};

// ----- Halay-inspired poses -----
// Halay is danced in a line with little fingers linked: arms either held up
// in a "W" (elbows out, hands at shoulder height) or lowered and swinging.

const W_ARMS: PoseAngles = { lUpperArm: 155, lForearm: -105, rUpperArm: 25, rForearm: -75 };
// Arms low and wide (linked to the neighbours), clearly different from hanging arms.
const LOW_ARMS: PoseAngles = { lUpperArm: 150, lForearm: 150, rUpperArm: 30, rForearm: 30 };
const LEGS_TOGETHER: PoseAngles = { lThigh: 95, lShin: 92, rThigh: 85, rShin: 88 };
const STEP_RIGHT: PoseAngles = { lThigh: 95, lShin: 92, rThigh: 50, rShin: 60 };
const DIP: PoseAngles = { lThigh: 125, lShin: 70, rThigh: 55, rShin: 110 };
// Mendil: the leader waves a handkerchief with the free (right) hand.
const MENDIL: PoseAngles = { ...W_ARMS, rUpperArm: -60, rForearm: -80 };

/** Library of hand-made key poses. */
export const POSES = {
  T: T_ARMS,
  Y: { lUpperArm: -125, lForearm: -125, rUpperArm: -55, rForearm: -55 },
  pointUpRight: POINT_UP_RIGHT,
  pointUpLeft: mirrorPose(POINT_UP_RIGHT),
  flex: { lUpperArm: 180, lForearm: -90, rUpperArm: 0, rForearm: -90 },
  leftArmUp: LEFT_ARM_UP,
  rightArmUp: mirrorPose(LEFT_ARM_UP),
  clapUp: { lUpperArm: -110, lForearm: -60, rUpperArm: -70, rForearm: -120 },
  handsOnHips: { lUpperArm: 130, lForearm: 40, rUpperArm: 50, rForearm: 140 },
  lungeLeft: LUNGE_LEFT,
  lungeRight: mirrorPose(LUNGE_LEFT),

  halayHold: W_ARMS,
  halayHoldStep: { ...W_ARMS, ...STEP_RIGHT },
  halayHoldTogether: { ...W_ARMS, ...LEGS_TOGETHER },
  halayHoldDip: { ...W_ARMS, ...DIP },
  halayLowStep: { ...LOW_ARMS, ...STEP_RIGHT },
  halayLowTogether: { ...LOW_ARMS, ...LEGS_TOGETHER },
  halayLowDip: { ...LOW_ARMS, ...DIP },
  mendil: MENDIL,
  mendilLeft: mirrorPose(MENDIL),
} satisfies Record<string, PoseAngles>;

export type PoseName = keyof typeof POSES;
