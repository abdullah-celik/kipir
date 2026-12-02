import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { hipCenterX, type Pose } from './landmarks';
import { PoseSmoother } from './smoothing';

export type ModelVariant = 'lite' | 'full';

const MODEL_URLS: Record<ModelVariant, string> = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};

const WASM_PATH = new URL(`${import.meta.env.BASE_URL}mediapipe/wasm`, window.location.href).href;

export const POSE_CONNECTIONS = PoseLandmarker.POSE_CONNECTIONS;

/**
 * Wraps MediaPipe PoseLandmarker: runs detection on video frames, keeps
 * players in a stable order (P1 = left side of the mirrored screen) and
 * smooths the landmarks.
 */
export class PoseTracker {
  private lastTs = -1;
  private smoothers: PoseSmoother[] = [];
  private landmarker: PoseLandmarker;
  private numPoses: number;
  readonly delegate: 'GPU' | 'CPU';

  private constructor(landmarker: PoseLandmarker, delegate: 'GPU' | 'CPU', numPoses: number) {
    this.landmarker = landmarker;
    this.delegate = delegate;
    this.numPoses = numPoses;
  }

  static async create(variant: ModelVariant, numPoses: number): Promise<PoseTracker> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const options = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: MODEL_URLS[variant], delegate },
      runningMode: 'VIDEO' as const,
      numPoses,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      const lm = await PoseLandmarker.createFromOptions(fileset, options('GPU'));
      return new PoseTracker(lm, 'GPU', numPoses);
    } catch (err) {
      console.warn('[pose] GPU delegate failed, falling back to CPU', err);
      const lm = await PoseLandmarker.createFromOptions(fileset, options('CPU'));
      return new PoseTracker(lm, 'CPU', numPoses);
    }
  }

  async setNumPoses(n: number): Promise<void> {
    if (n === this.numPoses) return;
    this.numPoses = n;
    await this.landmarker.setOptions({ numPoses: n });
    this.smoothers = [];
  }

  /** Raw (unsmoothed, unsorted) poses of everyone in the frame. */
  detectRaw(video: HTMLVideoElement | HTMLCanvasElement, nowMs: number): Pose[] {
    const ts = Math.max(Math.round(nowMs), this.lastTs + 1);
    this.lastTs = ts;
    const result = this.landmarker.detectForVideo(video, ts);
    return result.landmarks.map((lms) =>
      lms.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 })),
    );
  }

  /** Returns smoothed poses ordered left-to-right as seen on the mirrored screen. */
  detect(video: HTMLVideoElement | HTMLCanvasElement, nowMs: number): Pose[] {
    const poses = this.detectRaw(video, nowMs);
    const ts = this.lastTs;

    // Mirrored display: larger camera x = further left on screen.
    poses.sort((a, b) => hipCenterX(b) - hipCenterX(a));

    if (poses.length !== this.smoothers.length) {
      this.smoothers = poses.map(() => new PoseSmoother());
    }
    return poses.map((pose, i) => this.smoothers[i].smooth(pose, ts));
  }

  close(): void {
    this.landmarker.close();
  }
}
