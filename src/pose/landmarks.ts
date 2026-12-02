/** Index names for the 33 MediaPipe pose landmarks we care about. */
export const L = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

export interface Point {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** One tracked person: 33 normalized landmarks (0..1 in camera space). */
export type Pose = Point[];

export const VISIBLE = 0.5;

/** Landmarks that must be visible for "whole body in frame". */
const FULL_BODY = [
  L.leftShoulder,
  L.rightShoulder,
  L.leftHip,
  L.rightHip,
  L.leftKnee,
  L.rightKnee,
  L.leftAnkle,
  L.rightAnkle,
];

export function isFullBodyVisible(pose: Pose): boolean {
  return FULL_BODY.every((i) => {
    const p = pose[i];
    return p && p.visibility >= VISIBLE && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1;
  });
}

/** Horizontal centre of the hips in camera space (0..1). */
export function hipCenterX(pose: Pose): number {
  return (pose[L.leftHip].x + pose[L.rightHip].x) / 2;
}
