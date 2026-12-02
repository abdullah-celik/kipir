import { L, type Pose } from '../pose/landmarks';
import { PoseSmoother } from '../pose/smoothing';
import type { PoseTracker } from '../pose/tracker';
import type { PoseAngles } from '../routine/types';
import { poseToAngles } from '../scoring/angles';

/** Limb angles of the dancer at one moment of the source video. */
export interface Frame {
  t: number;
  /** In the game's mirrored convention (as if the video were a selfie camera). */
  angles: PoseAngles;
}

/** A point in the video, 0..1 in both directions (camera space, not mirrored). */
export interface VideoPoint {
  x: number;
  y: number;
}

/** Up to this many people are detected, so one can be picked from a group. */
export const MAX_DANCERS = 6;

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return resolve();
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.currentTime = t;
  });
}

/**
 * Recorded WebM files often report an infinite duration until the browser
 * has scanned to the end. Seeking far forward forces it to compute it.
 */
export async function ensureDuration(video: HTMLVideoElement): Promise<void> {
  if (video.readyState < 1) {
    await new Promise<void>((r) => video.addEventListener('loadedmetadata', () => r(), { once: true }));
  }
  if (Number.isFinite(video.duration)) return;
  await new Promise<void>((resolve) => {
    const onChange = () => {
      if (Number.isFinite(video.duration)) {
        video.removeEventListener('durationchange', onChange);
        resolve();
      }
    };
    video.addEventListener('durationchange', onChange);
    video.currentTime = 1e101;
  });
  await seek(video, 0);
}

/** Centre of the hips: a stable point to follow a dancer by. */
export function bodyCenter(pose: Pose): VideoPoint {
  return {
    x: (pose[L.leftHip].x + pose[L.rightHip].x) / 2,
    y: (pose[L.leftHip].y + pose[L.rightHip].y) / 2,
  };
}

/** Index of the pose whose body centre is nearest to `target` (distance in pixels). */
export function nearestDancer(
  poses: Pose[],
  target: VideoPoint,
  width: number,
  height: number,
): { index: number; distance: number } | null {
  let best: { index: number; distance: number } | null = null;
  poses.forEach((pose, index) => {
    const c = bodyCenter(pose);
    const distance = Math.hypot((c.x - target.x) * width, (c.y - target.y) * height);
    if (!best || distance < best.distance) best = { index, distance };
  });
  return best;
}

/** Everyone detected in the current video frame (for picking a dancer). */
export async function detectAt(video: HTMLVideoElement, tracker: PoseTracker, t: number): Promise<Pose[]> {
  video.pause();
  await seek(video, t);
  return tracker.detectRaw(video, performance.now());
}

/**
 * Steps through the video and runs pose detection on each sampled frame,
 * following one dancer: starting at `target`, each frame takes the person
 * nearest to where the dancer was last seen. Everything stays in the browser.
 */
export async function extractFrames(
  video: HTMLVideoElement,
  tracker: PoseTracker,
  opts: { start: number; end: number; fps: number; target: VideoPoint },
  onProgress: (fraction: number) => void,
  signal: { cancelled: boolean },
): Promise<Frame[]> {
  video.pause();
  const frames: Frame[] = [];
  const step = 1 / opts.fps;
  const total = Math.max(1, Math.floor((opts.end - opts.start) / step));
  const w = video.videoWidth;
  const h = video.videoHeight;
  // A dancer can't plausibly jump further than this between two samples.
  const maxJump = Math.max(w, h) * 0.12;
  const smoother = new PoseSmoother();
  let target = opts.target;
  let lostFor = 0;
  let ts = performance.now();

  for (let i = 0; i <= total; i++) {
    if (signal.cancelled) break;
    const t = opts.start + i * step;
    await seek(video, t);
    ts += 1000 / opts.fps;
    const poses = tracker.detectRaw(video, ts);
    const near = nearestDancer(poses, target, w, h);
    // On the first frame (or after losing them for a while) accept any distance.
    const limit = i === 0 || lostFor > opts.fps ? Infinity : maxJump * (1 + lostFor);
    if (near && near.distance <= limit) {
      const pose = smoother.smooth(poses[near.index], ts);
      target = bodyCenter(poses[near.index]);
      lostFor = 0;
      frames.push({ t, angles: poseToAngles(pose, w, h) });
    } else {
      lostFor++;
    }
    if (i % 5 === 0) onProgress(i / total);
  }
  onProgress(1);
  return frames;
}
