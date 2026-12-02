import type { PoseTracker } from '../pose/tracker';
import type { PoseAngles } from '../routine/types';
import { poseToAngles } from '../scoring/angles';

/** Limb angles of the dancer at one moment of the source video. */
export interface Frame {
  t: number;
  /** In the game's mirrored convention (as if the video were a selfie camera). */
  angles: PoseAngles;
}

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

/**
 * Steps through the video and runs pose detection on each sampled frame.
 * Everything stays in the browser.
 */
export async function extractFrames(
  video: HTMLVideoElement,
  tracker: PoseTracker,
  opts: { start: number; end: number; fps: number },
  onProgress: (fraction: number) => void,
  signal: { cancelled: boolean },
): Promise<Frame[]> {
  video.pause();
  const frames: Frame[] = [];
  const step = 1 / opts.fps;
  const total = Math.max(1, Math.floor((opts.end - opts.start) / step));
  let ts = performance.now();
  for (let i = 0; i <= total; i++) {
    if (signal.cancelled) break;
    const t = opts.start + i * step;
    await seek(video, t);
    ts += 1000 / opts.fps;
    const pose = tracker.detect(video, ts)[0];
    if (pose) frames.push({ t, angles: poseToAngles(pose, video.videoWidth, video.videoHeight) });
    if (i % 5 === 0) onProgress(i / total);
  }
  onProgress(1);
  return frames;
}
