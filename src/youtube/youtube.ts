/**
 * YouTube playback through the official IFrame Player API (embedding is
 * allowed by YouTube's terms; nothing is downloaded). The privacy-enhanced
 * youtube-nocookie.com host is used.
 */

// Minimal typings for the parts of the IFrame API we use.
interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  getVideoData?(): { title?: string; author?: string };
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      host?: string;
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YT_STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

/** Extracts the 11-character video id from the common YouTube URL shapes. */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    id = url.searchParams.get('v');
    const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
    if (!id && m) id = m[1];
  }
  return id && /^[\w-]{11}$/.test(id.slice(0, 11)) ? id.slice(0, 11) : null;
}

export const youTubeUrl = (id: string) => `https://youtu.be/${id}`;

let apiPromise: Promise<YTNamespace> | null = null;

function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT!);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error('Could not load the YouTube player'));
    };
    document.head.append(script);
  });
  return apiPromise;
}

/** Error codes from the IFrame API (100/101/150 = not found or embedding disabled). */
export class YouTubeError extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`YouTube error ${code}`);
    this.code = code;
  }
  get embedBlocked(): boolean {
    return this.code === 101 || this.code === 150 || this.code === 100;
  }
}

export class YouTubeVideo {
  readonly videoId: string;
  private readonly player: YTPlayer;
  private lastRaw = 0;
  private lastAt = 0;
  private seekTarget: number | null = null;
  private seekAt = 0;
  private listeners = new Set<(state: number) => void>();
  private errorListeners = new Set<(err: YouTubeError) => void>();

  private constructor(videoId: string, player: YTPlayer) {
    this.videoId = videoId;
    this.player = player;
  }

  /** Creates a player inside `container` (its content is replaced). */
  static async create(container: HTMLElement, videoId: string): Promise<YouTubeVideo> {
    const YT = await loadApi();
    const mount = document.createElement('div');
    container.replaceChildren(mount);
    return new Promise((resolve, reject) => {
      let video: YouTubeVideo | null = null;
      const player = new YT.Player(mount, {
        host: 'https://www.youtube-nocookie.com',
        videoId,
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => {
            video = new YouTubeVideo(videoId, player);
            resolve(video);
          },
          onStateChange: (e) => video?.listeners.forEach((fn) => fn(e.data)),
          onError: (e) => {
            const err = new YouTubeError(e.data);
            if (video) video.errorListeners.forEach((fn) => fn(err));
            else reject(err);
          },
        },
      });
    });
  }

  onStateChange(fn: (state: number) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onError(fn: (err: YouTubeError) => void): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  get state(): number {
    return this.player.getPlayerState();
  }

  get playing(): boolean {
    return this.state === YT_STATE.PLAYING;
  }

  get title(): string {
    return this.player.getVideoData?.().title ?? '';
  }

  get author(): string {
    return this.player.getVideoData?.().author ?? '';
  }

  /**
   * Current video time. The player updates its time in steps, so while
   * playing we extrapolate from the last update for a smooth game clock.
   */
  time(): number {
    const raw = this.player.getCurrentTime() || 0;
    const now = performance.now();
    // Right after a seek the player can still report the old position for a
    // moment; report the seek target until it catches up (or 3 s pass).
    if (this.seekTarget !== null) {
      if (Math.abs(raw - this.seekTarget) < 1 || now - this.seekAt > 3000) this.seekTarget = null;
      else return this.seekTarget;
    }
    if (raw !== this.lastRaw) {
      this.lastRaw = raw;
      this.lastAt = now;
    }
    if (!this.playing) return raw;
    const rate = this.player.getPlaybackRate() || 1;
    return raw + (Math.min(now - this.lastAt, 500) / 1000) * rate;
  }

  duration(): number {
    return this.player.getDuration() || 0;
  }

  play(): void {
    this.player.playVideo();
  }

  pause(): void {
    this.player.pauseVideo();
  }

  seek(t: number): void {
    const target = Math.max(0, t);
    this.player.seekTo(target, true);
    this.seekTarget = target;
    this.seekAt = performance.now();
    this.lastRaw = -1;
  }

  setRate(rate: number): void {
    this.player.setPlaybackRate(rate);
  }

  destroy(): void {
    this.listeners.clear();
    this.errorListeners.clear();
    this.player.destroy();
  }
}

/**
 * Game clock driven by a YouTube video: song time = video time − offset,
 * so a routine's beats line up with the video.
 */
export class YouTubeClock {
  private readonly video: YouTubeVideo;
  private readonly offset: number;

  constructor(video: YouTubeVideo, offset: number) {
    this.video = video;
    this.offset = offset;
  }

  time(): number {
    return this.video.time() - this.offset;
  }

  stop(): void {
    this.video.pause();
  }
}
