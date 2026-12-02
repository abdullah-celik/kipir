import '../style.css';
import './studio.css';
import { MUSIC_PRESETS, type MusicPreset } from '../audio/presets';
import { SongPlayer } from '../audio/player';
import { renderSong } from '../audio/synth';
import { startCamera, stopCamera } from '../camera/camera';
import { getLang, setLang } from '../i18n';
import { POSE_CONNECTIONS, PoseTracker } from '../pose/tracker';
import type { Pose } from '../pose/landmarks';
import { PoseSmoother } from '../pose/smoothing';
import { drawCoachPanel, drawFigure, fullPose } from '../render/coach';
import { mirrorPose } from '../routine/poses';
import {
  FIRST_MOVE_BEAT,
  deleteCustomRoutine,
  loadCustomRoutines,
  routineFromFile,
  saveCustomRoutine,
  slugify,
  validateRoutineFile,
  type RoutineFile,
} from '../routine/file';
import type { Routine } from '../routine/types';
import { applyTheme, readThemeColors, type Theme } from '../ui/theme';
import { loadPref, savePref } from '../ui/prefs';
import {
  MAX_DANCERS,
  bodyCenter,
  detectAt,
  ensureDuration,
  extractFrames,
  nearestDancer,
  type Frame,
  type VideoPoint,
} from './extract';
import {
  buildRoutineFile,
  candidates,
  motionEnergy,
  tapTempo,
  type BeatGrid,
  type Candidate,
  type RoutineMeta,
} from './generate';
import { applyStudioStrings, s, type StudioKey } from './strings';
import { poseToAngles } from '../scoring/angles';
import { YT_STATE, YouTubeError, YouTubeVideo, parseYouTubeId, youTubeUrl } from '../youtube/youtube';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const els = {
  video: $<HTMLVideoElement>('#src-video'),
  live: $<HTMLVideoElement>('#live'),
  videoEmpty: $('#video-empty'),
  recOverlay: $('#rec-overlay'),
  timeline: $<HTMLCanvasElement>('#timeline'),
  coach: $<HTMLCanvasElement>('#coach'),
  coachBox: $('.coach-box'),
  pickOverlay: $<HTMLCanvasElement>('#pick-overlay'),
  pickBtn: $<HTMLButtonElement>('#pick-btn'),
  pickClear: $<HTMLButtonElement>('#pick-clear'),
  pickHint: $('#pick-hint'),
  dancerStatus: $('#dancer-status'),
  langToggle: $<HTMLButtonElement>('#lang-toggle'),
  fileInput: $<HTMLInputElement>('#file-input'),
  recordOpen: $<HTMLButtonElement>('#record-open'),
  recorder: $('#recorder'),
  recBpm: $<HTMLInputElement>('#rec-bpm'),
  recMusic: $<HTMLSelectElement>('#rec-music'),
  recStart: $<HTMLButtonElement>('#rec-start'),
  recStop: $<HTMLButtonElement>('#rec-stop'),
  recStatus: $('#rec-status'),
  license: $<HTMLSelectElement>('#license'),
  author: $<HTMLInputElement>('#author'),
  sourceUrl: $<HTMLInputElement>('#source-url'),
  pExtract: $('#p-extract'),
  pGrid: $('#p-grid'),
  pMoves: $('#p-moves'),
  pSave: $('#p-save'),
  trimStart: $<HTMLInputElement>('#trim-start'),
  trimEnd: $<HTMLInputElement>('#trim-end'),
  extractBtn: $<HTMLButtonElement>('#extract-btn'),
  extractProgress: $<HTMLProgressElement>('#extract-progress'),
  extractStatus: $('#extract-status'),
  bpm: $<HTMLInputElement>('#bpm'),
  tap: $<HTMLButtonElement>('#tap'),
  firstMove: $<HTMLInputElement>('#first-move'),
  every: $<HTMLSelectElement>('#every'),
  legs: $<HTMLInputElement>('#legs'),
  swapSides: $<HTMLInputElement>('#swap-sides'),
  gridInfo: $('#grid-info'),
  moves: $('#moves'),
  titleEn: $<HTMLInputElement>('#title-en'),
  titleTr: $<HTMLInputElement>('#title-tr'),
  level: $<HTMLSelectElement>('#level'),
  theme: $<HTMLSelectElement>('#theme'),
  music: $<HTMLSelectElement>('#music'),
  saveBtn: $<HTMLButtonElement>('#save-btn'),
  downloadBtn: $<HTMLButtonElement>('#download-btn'),
  saveStatus: $('#save-status'),
  mineList: $('#mine-list'),
  importInput: $<HTMLInputElement>('#import-input'),
  mineStatus: $('#mine-status'),
  ytOpen: $<HTMLButtonElement>('#yt-open'),
  ytPanel: $('#yt-panel'),
  ytUrl: $<HTMLInputElement>('#yt-url'),
  ytLoad: $<HTMLButtonElement>('#yt-load'),
  ytRec: $<HTMLButtonElement>('#yt-rec'),
  ytStop: $<HTMLButtonElement>('#yt-stop'),
  ytSpeed: $<HTMLSelectElement>('#yt-speed'),
  ytStatus: $('#yt-status'),
  ytBox: $('#yt-box'),
  ytPlayer: $('#yt-player'),
  ytSaveNote: $('#yt-save-note'),
  serverAuto: $<HTMLButtonElement>('#server-auto'),
  watchStart: $<HTMLButtonElement>('#watch-start'),
  videoBox: $('.video-box'),
  serverBox: $<HTMLDetailsElement>('#server-box'),
  serverUrl: $<HTMLInputElement>('#server-url'),
  serverCheck: $<HTMLButtonElement>('#server-check'),
  serverStatus: $('#server-status'),
};

const coachCtx = els.coach.getContext('2d')!;
const timelineCtx = els.timeline.getContext('2d')!;

const st = {
  videoUrl: null as string | null,
  frames: [] as Frame[],
  energy: [] as { t: number; e: number }[],
  cands: [] as Candidate[],
  /** User's include/exclude choices per grid index. */
  overrides: new Map<number, boolean>(),
  tracker: null as PoseTracker | null,
  extracting: false,
  signal: { cancelled: false },
  taps: [] as number[],
  preview: null as Routine | null,
  routineId: null as string | null,
  idSuffix: Date.now().toString(36).slice(-5),
  liveStream: null as MediaStream | null,
  recorder: null as MediaRecorder | null,
  recording: null as null | { bpm: number; music: MusicPreset; firstMove: number },
  song: new SongPlayer(),
  stopTimer: 0,
  /** Body centre of the dancer to follow at the start time (null = auto: the middle one). */
  target: null as VideoPoint | null,
  picking: false,
  pickPoses: [] as Pose[],
  /** Dance-along mode: the source is a YouTube video instead of a file. */
  yt: null as YouTubeVideo | null,
  ytRecording: false,
  liveTracker: null as PoseTracker | null,
  lastLiveTime: -1,
  /** YouTube video the routine should play over (dance-along or home-server fetch). */
  ytLinkId: null as string | null,
  /** "Watch & create": tab capture of the YouTube player. */
  watching: false,
  watchStream: null as MediaStream | null,
  watchVideo: null as HTMLVideoElement | null,
  watchCanvas: document.createElement('canvas'),
  watchTracker: null as PoseTracker | null,
  watchTarget: { x: 0.5, y: 0.55 } as VideoPoint,
  watchSmoother: null as PoseSmoother | null,
  watchLost: 0,
  watchLastT: -1,
  watchLastFrame: -1,
  watchScrollY: 0,
  watchPauseUntil: 0,
};

// ---------- Media source: a video file or a YouTube video ----------

function mediaTime(): number {
  return st.yt ? st.yt.time() : els.video.currentTime;
}

function mediaDuration(): number {
  const d = st.yt ? st.yt.duration() : els.video.duration;
  return Number.isFinite(d) ? d : 0;
}

function mediaSeek(t: number): void {
  if (st.yt) st.yt.seek(t);
  else els.video.currentTime = t;
}

function mediaPause(): void {
  if (st.yt) st.yt.pause();
  else els.video.pause();
}

// ---------- Helpers ----------

const fmt = (t: number) => {
  const m = Math.floor(t / 60);
  const sec = (t - m * 60).toFixed(1).padStart(4, '0');
  return `${m}:${sec}`;
};

function show(el: HTMLElement, visible = true): void {
  el.hidden = !visible;
}

function grid(): BeatGrid {
  const duration = mediaDuration();
  return {
    bpm: Math.min(220, Math.max(50, Number(els.bpm.value) || 110)),
    firstMove: Math.max(0, Number(els.firstMove.value) || 0),
    every: (Number(els.every.value) as 1 | 2 | 4) || 2,
    end: Math.min(duration, Number(els.trimEnd.value) || duration),
    swapSides: els.swapSides.checked,
    legs: els.legs.checked,
  };
}

function meta(): RoutineMeta {
  const en = els.titleEn.value.trim();
  const tr = els.titleTr.value.trim() || en;
  // The id is fixed on first save, so re-saving updates the same routine.
  const id = st.routineId ?? `${slugify(en || 'routine')}-${st.idSuffix}`;
  const license = els.license.value;
  const author = els.author.value.trim();
  const url = els.sourceUrl.value.trim();
  return {
    id,
    title: { en: en || 'Untitled', tr: tr || 'Adsız' },
    level: Number(els.level.value) as 1 | 2 | 3,
    theme: els.theme.value as Theme,
    music: st.yt || st.ytLinkId ? 'metronome' : (els.music.value as MusicPreset),
    credits: st.yt
      ? `Dance-along to ${youTubeUrl(st.yt.videoId)}${author ? ` (${author})` : ''}; moves recorded by the player`
      : st.ytLinkId
        ? `Moves extracted from ${youTubeUrl(st.ytLinkId)}${author ? ` (${author})` : ''}; personal use`
        : `Choreography: ${author || 'unknown'} (${license || 'no license'})${url ? ` ${url}` : ''}`,
    source: { license, ...(author ? { author } : {}), ...(url ? { url } : {}) },
  };
}

function populateMusicSelects(): void {
  for (const sel of [els.music, els.recMusic]) {
    const value = sel.value || 'neon';
    sel.replaceChildren(
      ...MUSIC_PRESETS.map((p) => {
        const o = document.createElement('option');
        o.value = p;
        o.textContent = s(`music.${p}` as StudioKey);
        return o;
      }),
    );
    sel.value = value;
  }
}

// ---------- Loading a video ----------

async function loadVideo(
  url: string,
  prefill?: { bpm?: number; firstMove?: number; music?: MusicPreset; license?: string; youtubeId?: string },
): Promise<void> {
  if (st.videoUrl?.startsWith('blob:')) URL.revokeObjectURL(st.videoUrl);
  st.videoUrl = url;
  leaveYouTube();
  st.ytLinkId = prefill?.youtubeId ?? null;
  // Remote videos (home server) must be CORS-enabled for pose detection.
  els.video.crossOrigin = 'anonymous';
  st.frames = [];
  st.energy = [];
  st.cands = [];
  st.overrides.clear();
  st.preview = null;
  st.routineId = null;
  st.idSuffix = Date.now().toString(36).slice(-5);
  show(els.coachBox, false);
  setTarget(null);

  els.video.src = url;
  show(els.video);
  show(els.live, false);
  show(els.videoEmpty, false);
  await ensureDuration(els.video);

  const d = els.video.duration;
  els.trimStart.value = prefill?.firstMove !== undefined ? Math.max(0, prefill.firstMove - 1).toFixed(1) : '0';
  els.trimEnd.value = d.toFixed(1);
  if (prefill?.bpm) els.bpm.value = String(prefill.bpm);
  if (prefill?.firstMove !== undefined) els.firstMove.value = prefill.firstMove.toFixed(2);
  if (prefill?.music) els.music.value = prefill.music;
  if (prefill?.license) els.license.value = prefill.license;
  show(els.ytSaveNote, !!st.ytLinkId);
  show(els.pExtract);
  show(els.timeline);
  [els.pGrid, els.pMoves, els.pSave].forEach((p) => show(p, false));
  els.extractStatus.textContent = '';
}

els.fileInput.addEventListener('change', () => {
  const file = els.fileInput.files?.[0];
  if (!file) return;
  stopLive();
  void loadVideo(URL.createObjectURL(file));
  els.fileInput.value = '';
});

// ---------- Extraction ----------

els.extractBtn.addEventListener('click', async () => {
  if (st.extracting) {
    st.signal.cancelled = true;
    return;
  }
  st.extracting = true;
  st.signal = { cancelled: false };
  els.extractBtn.textContent = '■';
  show(els.extractProgress);
  try {
    els.extractStatus.textContent = s('extract.loading');
    const tracker = await ensureTracker();
    const start = Math.max(0, Number(els.trimStart.value) || 0);
    const end = Math.min(els.video.duration, Number(els.trimEnd.value) || els.video.duration);
    st.frames = await extractFrames(
      els.video,
      tracker,
      // Auto: start from the dancer nearest the middle of the frame.
      { start, end, fps: 15, target: st.target ?? { x: 0.5, y: 0.55 } },
      (p) => {
        els.extractProgress.value = p;
        els.extractStatus.textContent = s('extract.progress', { p: Math.round(p * 100) });
      },
      st.signal,
    );
    st.energy = motionEnergy(st.frames);
    if (!st.frames.length) {
      els.extractStatus.textContent = s('extract.none');
    } else {
      els.extractStatus.textContent = s('extract.done', { n: st.frames.length });
      if (!Number(els.firstMove.value)) els.firstMove.value = start.toFixed(2);
      [els.pGrid, els.pMoves, els.pSave].forEach((p) => show(p));
      recompute();
    }
  } catch (err) {
    console.error(err);
    els.extractStatus.textContent = String(err);
  } finally {
    st.extracting = false;
    els.extractBtn.textContent = s('extract.run');
    show(els.extractProgress, false);
  }
});

async function ensureTracker(): Promise<PoseTracker> {
  if (!st.tracker) {
    try {
      st.tracker = await PoseTracker.create('full', MAX_DANCERS);
    } catch {
      st.tracker = await PoseTracker.create('lite', MAX_DANCERS);
    }
  }
  return st.tracker;
}

// ---------- Picking the dancer to follow ----------

function setTarget(target: VideoPoint | null): void {
  st.target = target;
  st.picking = false;
  show(els.pickOverlay, false);
  show(els.pickHint, false);
  show(els.pickClear, target !== null);
  els.dancerStatus.textContent = s(target ? 'dancer.picked' : 'dancer.autoStatus');
}

/** Where the video picture sits inside the <video> element (letterboxing). */
function videoContentRect(): { x: number; y: number; w: number; h: number } {
  const ew = els.video.clientWidth;
  const eh = els.video.clientHeight;
  const vr = els.video.videoWidth / els.video.videoHeight || 16 / 9;
  const w = Math.min(ew, eh * vr);
  const h = w / vr;
  return { x: (ew - w) / 2, y: (eh - h) / 2, w, h };
}

function drawPickOverlay(): void {
  const cv = els.pickOverlay;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(cv.clientWidth * dpr);
  cv.height = Math.round(cv.clientHeight * dpr);
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const r = videoContentRect();
  const px = (x: number) => r.x + x * r.w;
  const py = (y: number) => r.y + y * r.h;
  const c = readThemeColors();
  st.pickPoses.forEach((pose, i) => {
    ctx.strokeStyle = c.accent2;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const { start, end } of POSE_CONNECTIONS) {
      if (start < 11 || end < 11 || start > 28 || end > 28) continue;
      ctx.moveTo(px(pose[start].x), py(pose[start].y));
      ctx.lineTo(px(pose[end].x), py(pose[end].y));
    }
    ctx.stroke();
    const head = pose[0];
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.arc(px(head.x), py(head.y) - 18, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), px(head.x), py(head.y) - 18);
  });
}

els.pickBtn.addEventListener('click', async () => {
  show(els.pickHint);
  els.pickHint.textContent = s('dancer.loading');
  const tracker = await ensureTracker();
  const start = Math.max(0, Number(els.trimStart.value) || 0);
  st.pickPoses = await detectAt(els.video, tracker, start);
  if (!st.pickPoses.length) {
    els.pickHint.textContent = s('dancer.none');
    return;
  }
  st.picking = true;
  els.pickHint.textContent = s('dancer.pickHint');
  show(els.pickOverlay);
  drawPickOverlay();
});

els.pickOverlay.addEventListener('click', (e) => {
  if (!st.picking) return;
  const rect = els.pickOverlay.getBoundingClientRect();
  const r = videoContentRect();
  const point = {
    x: (e.clientX - rect.left - r.x) / r.w,
    y: (e.clientY - rect.top - r.y) / r.h,
  };
  const near = nearestDancer(st.pickPoses, point, els.video.videoWidth, els.video.videoHeight);
  if (near) setTarget(bodyCenter(st.pickPoses[near.index]));
});

els.pickClear.addEventListener('click', () => setTarget(null));

// The picked dancer is located at the start time; a new start means picking again.
els.trimStart.addEventListener('change', () => {
  if (st.target) setTarget(null);
});

// ---------- Beat grid ----------

function recompute(): void {
  if (!st.frames.length) return;
  const g = grid();
  st.cands = candidates(st.frames, g).map((c) => ({
    ...c,
    include: st.overrides.get(c.index) ?? c.include,
  }));
  const included = st.cands.filter((c) => c.include).length;
  els.gridInfo.textContent = s('grid.info', {
    n: included,
    s: ((g.every * 60) / g.bpm).toFixed(2),
  });
  const file = withYouTube(buildRoutineFile(st.cands, g, meta()), g);
  st.preview = file.moves.length ? routineFromFile(file) : null;
  show(els.coachBox, st.preview !== null);
  renderMoves();
}

for (const el of [els.bpm, els.firstMove, els.every, els.legs, els.swapSides, els.trimEnd]) {
  el.addEventListener('input', recompute);
  el.addEventListener('change', recompute);
}
// A different grid means different moves: forget per-move choices.
for (const el of [els.bpm, els.firstMove, els.every]) {
  el.addEventListener('change', () => {
    st.overrides.clear();
    recompute();
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-now]').forEach((btn) =>
  btn.addEventListener('click', () => {
    const input = $<HTMLInputElement>(`#${btn.dataset.now}`);
    input.value = mediaTime().toFixed(2);
    input.dispatchEvent(new Event('change'));
  }),
);

document.querySelectorAll<HTMLButtonElement>('[data-nudge]').forEach((btn) =>
  btn.addEventListener('click', () => {
    const v = Math.max(0, (Number(els.firstMove.value) || 0) + Number(btn.dataset.nudge));
    els.firstMove.value = v.toFixed(2);
    els.firstMove.dispatchEvent(new Event('change'));
  }),
);

els.tap.addEventListener('click', () => {
  const now = performance.now();
  if (st.taps.length && now - st.taps[st.taps.length - 1] > 2000) st.taps = [];
  st.taps.push(now);
  const bpm = tapTempo(st.taps);
  if (bpm) {
    els.bpm.value = String(bpm);
    els.bpm.dispatchEvent(new Event('change'));
  }
});

// ---------- Moves ----------

function renderMoves(): void {
  const c = readThemeColors();
  els.moves.replaceChildren(
    ...st.cands.map((cand) => {
      const card = document.createElement('div');
      card.className = 'move-card';
      card.dataset.off = String(!cand.include);

      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 120;
      const ctx = canvas.getContext('2d')!;
      drawFigure(ctx, fullPose(cand.pose), 48, 34, 20, {
        color: cand.include ? c.accent2 : c.muted,
        glow: 'transparent',
        lineWidth: 4,
      });
      canvas.title = fmt(cand.t);
      canvas.addEventListener('click', () => {
        mediaPause();
        mediaSeek(cand.t);
      });

      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = cand.include;
      box.addEventListener('change', () => {
        st.overrides.set(cand.index, box.checked);
        recompute();
      });
      label.append(box, ` #${cand.index + 1} · ${fmt(cand.t)}`);

      card.append(canvas, label);
      return card;
    }),
  );
}

// ---------- Save / download ----------

function currentFile(): RoutineFile | null {
  els.saveStatus.textContent = '';
  if (!els.titleEn.value.trim()) {
    els.saveStatus.textContent = s('save.needTitle');
    els.titleEn.focus();
    return null;
  }
  if (!els.license.value) {
    els.saveStatus.textContent = s('save.needLicense');
    els.license.focus();
    return null;
  }
  const g = grid();
  const file = withYouTube(buildRoutineFile(st.cands, g, meta()), g);
  if (file.moves.length < 4) {
    els.saveStatus.textContent = s('save.needMoves');
    return null;
  }
  return file;
}

function download(file: RoutineFile): void {
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${file.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

els.saveBtn.addEventListener('click', () => {
  const file = currentFile();
  if (!file) return;
  saveCustomRoutine(file);
  st.routineId = file.id;
  els.saveStatus.textContent = s('save.saved');
  renderMine();
});

els.downloadBtn.addEventListener('click', () => {
  if (els.license.value === 'Personal use (YouTube)') {
    els.saveStatus.textContent = s('save.noExport');
    return;
  }
  const file = currentFile();
  if (!file) return;
  download(file);
  els.saveStatus.textContent = s('save.downloaded');
});

els.theme.addEventListener('change', () => {
  applyTheme(els.theme.value as Theme);
  recompute();
});
for (const el of [els.titleEn, els.titleTr, els.level, els.music]) el.addEventListener('change', recompute);

// ---------- My routines ----------

function renderMine(): void {
  const list = loadCustomRoutines();
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'help';
    p.textContent = s('mine.empty');
    els.mineList.replaceChildren(p);
    return;
  }
  const lang = getLang();
  els.mineList.replaceChildren(
    ...list.map((f) => {
      const row = document.createElement('div');
      row.className = 'mine-row';
      const name = document.createElement('span');
      name.textContent = `${f.title[lang]} · ${s('mine.moves', { n: f.moves.length })} · ${f.bpm} BPM`;
      const dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'pill small';
      dl.textContent = s('mine.download');
      dl.addEventListener('click', () => download(f));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'pill small danger';
      del.textContent = s('mine.delete');
      del.addEventListener('click', () => {
        if (!confirm(s('mine.confirmDelete', { name: f.title[lang] }))) return;
        deleteCustomRoutine(f.id);
        renderMine();
      });
      row.append(name, dl, del);
      return row;
    }),
  );
}

els.importInput.addEventListener('change', async () => {
  const file = els.importInput.files?.[0];
  els.importInput.value = '';
  if (!file) return;
  try {
    const parsed = validateRoutineFile(JSON.parse(await file.text()));
    if (!parsed) throw new Error('invalid');
    saveCustomRoutine(parsed);
    els.mineStatus.textContent = s('mine.imported', { name: parsed.title[getLang()] });
    renderMine();
  } catch {
    els.mineStatus.textContent = s('mine.invalid');
  }
});

// ---------- Record yourself ----------

function stopLive(): void {
  stopCamera(st.liveStream);
  st.liveStream = null;
  els.live.srcObject = null;
  show(els.live, false);
}

els.recordOpen.addEventListener('click', async () => {
  show(els.recorder);
  if (typeof MediaRecorder === 'undefined') {
    els.recStatus.textContent = s('rec.unsupported');
    els.recStart.disabled = true;
    return;
  }
  els.recStatus.textContent = s('rec.camera');
  try {
    st.liveStream ??= await startCamera(els.live);
  } catch (err) {
    els.recStatus.textContent = String(err);
    return;
  }
  show(els.live);
  show(els.video, false);
  show(els.videoEmpty, false);
  els.recStatus.textContent = s('rec.ready');
});

/** A throwaway routine just to generate the backing track for recording. */
function backingRoutine(bpm: number, music: MusicPreset, bodyBars: number): Routine {
  return routineFromFile({
    format: 'kipir-routine',
    version: 1,
    id: 'recording',
    title: { en: 'Recording', tr: 'Kayıt' },
    level: 1,
    bpm,
    theme: 'neon',
    music,
    credits: '',
    moves: [{ beat: FIRST_MOVE_BEAT + bodyBars * 4 - 1, pose: { lUpperArm: 90 } }],
  });
}

els.recStart.addEventListener('click', async () => {
  if (!st.liveStream) return;
  const bpm = Math.min(180, Math.max(60, Number(els.recBpm.value) || 110));
  const music = els.recMusic.value as MusicPreset;
  els.recStart.disabled = true;
  const buffer = await renderSong(backingRoutine(bpm, music, 16));

  const mime = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  const chunks: Blob[] = [];
  const rec = new MediaRecorder(st.liveStream, mime ? { mimeType: mime } : undefined);
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start(250);
  const recStart = performance.now();
  const leadIn = 0.3;
  await st.song.play(buffer, leadIn);
  const audioStart = performance.now() + leadIn * 1000;
  st.recorder = rec;
  st.recording = {
    bpm,
    music,
    firstMove: (audioStart - recStart) / 1000 + (FIRST_MOVE_BEAT * 60) / bpm,
  };
  els.recStop.disabled = false;
  show(els.recOverlay);
  st.stopTimer = window.setTimeout(() => void stopRecording(), (buffer.duration + leadIn) * 1000);

  async function stopRecording(): Promise<void> {
    clearTimeout(st.stopTimer);
    if (rec.state !== 'inactive') rec.stop();
    st.song.stop();
    await stopped;
    const info = st.recording!;
    st.recorder = null;
    st.recording = null;
    show(els.recOverlay, false);
    els.recStop.disabled = true;
    els.recStart.disabled = false;
    stopLive();
    const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
    els.recStatus.textContent = s('rec.done');
    await loadVideo(URL.createObjectURL(blob), { ...info, license: 'Own recording' });
  }
  els.recStop.onclick = () => void stopRecording();
});

// ---------- YouTube dance-along ----------

/** Dance-along routines play over the video: map its time onto the beat grid. */
function withYouTube(file: RoutineFile, g: BeatGrid): RoutineFile {
  const videoId = st.yt?.videoId ?? st.ytLinkId;
  if (!videoId) return file;
  return {
    ...file,
    youtube: {
      videoId,
      offset: Math.round((g.firstMove - (FIRST_MOVE_BEAT * 60) / g.bpm) * 1000) / 1000,
      start: Math.max(0, Math.floor(g.firstMove - 6)),
    },
  };
}

function leaveYouTube(): void {
  if (st.ytRecording) void finishDanceAlong();
  if (st.watching) finishWatching();
  els.watchStart.disabled = true;
  st.yt?.destroy();
  st.yt = null;
  show(els.ytBox, false);
  show(els.ytSaveNote, false);
  els.ytRec.disabled = true;
}

els.ytOpen.addEventListener('click', () => {
  show(els.ytPanel);
  els.ytUrl.focus();
});

els.ytLoad.addEventListener('click', async () => {
  const id = parseYouTubeId(els.ytUrl.value);
  if (!id) {
    els.ytStatus.textContent = s('yt.badUrl');
    return;
  }
  els.ytStatus.textContent = s('yt.loading');
  els.ytRec.disabled = true;
  stopLive();
  leaveYouTube();
  if (st.videoUrl) URL.revokeObjectURL(st.videoUrl);
  st.videoUrl = null;
  els.video.removeAttribute('src');
  show(els.video, false);
  show(els.videoEmpty, false);
  show(els.ytBox);
  try {
    st.yt = await YouTubeVideo.create(els.ytPlayer, id);
  } catch (err) {
    show(els.ytBox, false);
    show(els.videoEmpty);
    els.ytStatus.textContent = s(err instanceof YouTubeError && err.embedBlocked ? 'yt.blocked' : 'yt.failed');
    return;
  }
  st.yt.onError((err) => {
    els.ytStatus.textContent = s(err.embedBlocked ? 'yt.blocked' : 'yt.failed');
  });
  st.yt.onStateChange((state) => {
    if (state === YT_STATE.ENDED && st.ytRecording) void finishDanceAlong();
    if (state === YT_STATE.ENDED && st.watching) finishWatching();
  });
  // Reset the routine being built.
  st.frames = [];
  st.energy = [];
  st.cands = [];
  st.overrides.clear();
  st.preview = null;
  st.routineId = null;
  st.idSuffix = Date.now().toString(36).slice(-5);
  setTarget(null);
  show(els.coachBox, false);
  [els.pExtract, els.pGrid, els.pMoves, els.pSave].forEach((p) => show(p, false));
  show(els.timeline);

  els.sourceUrl.value = youTubeUrl(id);
  els.author.value = st.yt.author;
  els.license.value = 'Own recording';
  if (!els.titleEn.value) els.titleEn.value = st.yt.title.slice(0, 60);
  show(els.ytSaveNote);
  els.ytRec.disabled = false;
  els.watchStart.disabled = false;
  els.ytStatus.textContent = s('yt.ready', { title: st.yt.title || id });
});

els.ytSpeed.addEventListener('change', () => st.yt?.setRate(Number(els.ytSpeed.value)));

els.ytRec.addEventListener('click', async () => {
  if (!st.yt) return;
  els.ytRec.disabled = true;
  els.ytStatus.textContent = s('yt.camera');
  try {
    st.liveStream ??= await startCamera(els.live);
    if (!st.liveTracker) {
      try {
        st.liveTracker = await PoseTracker.create('full', 1);
      } catch {
        st.liveTracker = await PoseTracker.create('lite', 1);
      }
    }
  } catch (err) {
    els.ytStatus.textContent = String(err);
    els.ytRec.disabled = false;
    return;
  }
  els.live.classList.add('corner');
  show(els.live);
  st.frames = [];
  st.lastLiveTime = -1;
  st.ytRecording = true;
  els.ytStop.disabled = false;
  st.yt.setRate(Number(els.ytSpeed.value));
  st.yt.play();
});

els.ytStop.addEventListener('click', () => {
  if (st.watching) finishWatching();
  else void finishDanceAlong();
});

/** Called every frame while recording: store the player's pose at the video's time. */
function recordDanceAlongFrame(): void {
  if (!st.ytRecording || !st.yt || !st.liveTracker || !st.yt.playing) return;
  if (!els.live.videoWidth || els.live.currentTime === st.lastLiveTime) return;
  st.lastLiveTime = els.live.currentTime;
  const pose = st.liveTracker.detect(els.live, performance.now())[0];
  if (!pose) return;
  const selfie = poseToAngles(pose, els.live.videoWidth, els.live.videoHeight);
  // The player copies the video like a mirror, so their selfie view matches
  // the video. Stored in "video" convention (candidates() mirrors it back).
  st.frames.push({ t: st.yt.time(), angles: mirrorPose(selfie) });
  if (st.frames.length % 10 === 0) els.ytStatus.textContent = s('yt.recording', { n: st.frames.length });
}

async function finishDanceAlong(): Promise<void> {
  if (!st.ytRecording) return;
  st.ytRecording = false;
  st.yt?.pause();
  els.ytStop.disabled = true;
  els.ytRec.disabled = false;
  els.live.classList.remove('corner');
  stopLive();
  st.frames.sort((a, b) => a.t - b.t);
  if (st.frames.length < 20) {
    els.ytStatus.textContent = s('yt.tooFew');
    return;
  }
  st.energy = motionEnergy(st.frames);
  const first = st.frames[0].t;
  const last = st.frames[st.frames.length - 1].t;
  els.trimStart.value = first.toFixed(1);
  els.trimEnd.value = last.toFixed(1);
  if (!Number(els.firstMove.value) || Number(els.firstMove.value) < first) els.firstMove.value = first.toFixed(2);
  st.overrides.clear();
  [els.pGrid, els.pMoves, els.pSave].forEach((p) => show(p));
  els.ytStatus.textContent = s('yt.done', { n: st.frames.length });
  recompute();
}

// ---------- Watch & create: tab capture of the YouTube player ----------

type DisplayMediaOptions = DisplayMediaStreamOptions & {
  preferCurrentTab?: boolean;
  selfBrowserSurface?: 'include' | 'exclude';
};

els.watchStart.addEventListener('click', async () => {
  if (!st.yt || st.watching || st.ytRecording) return;
  if (!navigator.mediaDevices?.getDisplayMedia) {
    els.ytStatus.textContent = s('watch.unsupported');
    return;
  }
  let stream: MediaStream;
  try {
    // Ask to share this tab; the capture is cropped to the YouTube player.
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser', frameRate: 30 },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
    } as DisplayMediaOptions);
  } catch {
    els.ytStatus.textContent = s('watch.denied');
    return;
  }
  const track = stream.getVideoTracks()[0];
  const surface = (track.getSettings() as { displaySurface?: string }).displaySurface;
  if (surface && surface !== 'browser') {
    stream.getTracks().forEach((t) => t.stop());
    els.ytStatus.textContent = s('watch.wrongSurface');
    return;
  }

  els.watchStart.disabled = true;
  els.ytRec.disabled = true;
  els.ytStatus.textContent = s('watch.loading');
  try {
    if (!st.watchTracker) {
      try {
        st.watchTracker = await PoseTracker.create('full', MAX_DANCERS);
      } catch {
        st.watchTracker = await PoseTracker.create('lite', MAX_DANCERS);
      }
    }
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    els.ytStatus.textContent = String(err);
    els.watchStart.disabled = false;
    els.ytRec.disabled = false;
    return;
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  track.addEventListener('ended', () => finishWatching()); // "Stop sharing" in the browser bar

  st.watchStream = stream;
  st.watchVideo = video;
  st.watchTarget = st.target ?? { x: 0.5, y: 0.55 };
  st.watchSmoother = new PoseSmoother();
  st.watchLost = 0;
  st.watchLastT = -1;
  st.watchLastFrame = -1;
  st.frames = [];
  st.watching = true;
  els.videoBox.classList.add('watching');
  els.videoBox.scrollIntoView({ block: 'nearest' });
  st.watchScrollY = window.scrollY;
  st.watchPauseUntil = performance.now() + 300;
  // Sample every captured frame (not just animation frames) where supported.
  const rvfc = (video as HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: () => void) => number;
  }).requestVideoFrameCallback?.bind(video);
  if (rvfc) {
    const onFrame = () => {
      if (!st.watching || st.watchVideo !== video) return;
      watchFrame();
      rvfc(onFrame);
    };
    rvfc(onFrame);
  }
  els.ytStop.disabled = false;
  els.license.value = 'Personal use (YouTube)';
  els.author.value = st.yt.author || els.author.value;
  st.yt.setRate(Number(els.ytSpeed.value));
  st.yt.play();
});

/** Called every frame while watching: crop the player out of the tab capture and detect poses. */
function watchFrame(): void {
  const video = st.watchVideo;
  if (!st.watching || !st.yt || !st.watchTracker || !video || !video.videoWidth) return;
  if (!st.yt.playing || video.currentTime === st.watchLastFrame) return;
  st.watchLastFrame = video.currentTime;

  const t = st.yt.time();
  // Ads and buffering: the main video's time doesn't move, so skip those frames.
  if (t <= st.watchLastT + 0.01) return;
  // While the page scrolls, the captured frame lags behind the player's
  // position on screen, so the crop would be off: skip a moment.
  const now = performance.now();
  if (window.scrollY !== st.watchScrollY) {
    st.watchScrollY = window.scrollY;
    st.watchPauseUntil = now + 300;
  }
  if (now < st.watchPauseUntil) return;

  const rect = els.ytBox.getBoundingClientRect();
  if (rect.width < 50 || rect.bottom <= 0 || rect.top >= window.innerHeight) return;
  const sx = video.videoWidth / window.innerWidth;
  const sy = video.videoHeight / window.innerHeight;
  const cropW = rect.width * sx;
  const cropH = rect.height * sy;
  const scale = Math.min(1, 640 / cropW);
  const cv = st.watchCanvas;
  cv.width = Math.round(cropW * scale);
  cv.height = Math.round(cropH * scale);
  cv.getContext('2d')!.drawImage(video, rect.left * sx, rect.top * sy, cropW, cropH, 0, 0, cv.width, cv.height);

  st.watchLastT = t;
  const ts = performance.now();
  const poses = st.watchTracker.detectRaw(cv, ts);
  const near = nearestDancer(poses, st.watchTarget, cv.width, cv.height);
  const limit = st.frames.length === 0 || st.watchLost > 15 ? Infinity : Math.max(cv.width, cv.height) * 0.12 * (1 + st.watchLost);
  if (near && near.distance <= limit) {
    const pose = st.watchSmoother!.smooth(poses[near.index], ts);
    st.watchTarget = bodyCenter(poses[near.index]);
    st.watchLost = 0;
    st.frames.push({ t, angles: poseToAngles(pose, cv.width, cv.height) });
    if (st.frames.length % 10 === 0) els.ytStatus.textContent = s('watch.running', { n: st.frames.length });
  } else {
    st.watchLost++;
  }
}

function finishWatching(): void {
  if (!st.watching) return;
  st.watching = false;
  st.watchStream?.getTracks().forEach((t) => t.stop());
  st.watchStream = null;
  st.watchVideo = null;
  st.yt?.pause();
  els.videoBox.classList.remove('watching');
  els.ytStop.disabled = true;
  els.watchStart.disabled = !st.yt;
  els.ytRec.disabled = !st.yt;
  st.frames.sort((a, b) => a.t - b.t);
  if (st.frames.length < 20) {
    els.ytStatus.textContent = s('watch.tooFew');
    return;
  }
  showCapturedFrames();
  els.ytStatus.textContent = s('watch.done', { n: st.frames.length });
}

/** After recording or watching: set up the beat grid and moves from st.frames. */
function showCapturedFrames(): void {
  st.energy = motionEnergy(st.frames);
  const first = st.frames[0].t;
  const last = st.frames[st.frames.length - 1].t;
  els.trimStart.value = first.toFixed(1);
  els.trimEnd.value = last.toFixed(1);
  if (!Number(els.firstMove.value) || Number(els.firstMove.value) < first) els.firstMove.value = first.toFixed(2);
  st.overrides.clear();
  [els.pGrid, els.pMoves, els.pSave].forEach((p) => show(p));
  recompute();
}

// ---------- Home server (e.g. a Jetson on Tailscale) ----------

const SERVER_KEY = 'homeServer';

function serverBase(): string | null {
  const v = els.serverUrl.value.trim().replace(/\/+$/, '');
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.hostname === 'localhost' ? u.origin : null;
  } catch {
    return null;
  }
}

els.serverUrl.value = loadPref(SERVER_KEY) ?? '';
if (!els.serverUrl.value) els.serverBox.open = false;
els.serverUrl.addEventListener('change', () => savePref(SERVER_KEY, els.serverUrl.value.trim()));

els.serverCheck.addEventListener('click', async () => {
  const base = serverBase();
  if (!base) {
    els.serverStatus.textContent = s('server.needUrl');
    return;
  }
  savePref(SERVER_KEY, base);
  try {
    const r = await fetch(`${base}/health`, { cache: 'no-store' });
    const j = (await r.json()) as { ok?: boolean; ytdlp?: string };
    els.serverStatus.textContent = j.ok ? s('server.ok', { v: j.ytdlp ?? '?' }) : s('server.fail');
  } catch {
    els.serverStatus.textContent = s('server.fail');
  }
});

els.serverAuto.addEventListener('click', async () => {
  const id = parseYouTubeId(els.ytUrl.value);
  if (!id) {
    els.ytStatus.textContent = s('yt.badUrl');
    return;
  }
  const base = serverBase();
  if (!base) {
    els.serverBox.open = true;
    els.ytStatus.textContent = s('server.needUrl');
    els.serverUrl.focus();
    return;
  }
  els.serverAuto.disabled = true;
  els.ytStatus.textContent = s('server.fetching');
  try {
    const r = await fetch(`${base}/fetch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: youTubeUrl(id) }),
    });
    const j = (await r.json()) as { error?: string; id?: string; title?: string; uploader?: string; video?: string };
    if (!r.ok || !j.video) throw new Error(j.error ?? `HTTP ${r.status}`);
    stopLive();
    await loadVideo(`${base}${j.video}`, { youtubeId: id, license: 'Personal use (YouTube)' });
    els.sourceUrl.value = youTubeUrl(id);
    els.author.value = j.uploader ?? '';
    if (!els.titleEn.value) els.titleEn.value = (j.title ?? '').slice(0, 60);
    els.ytStatus.textContent = s('server.fetched', { title: j.title ?? id });
  } catch (err) {
    const msg = err instanceof TypeError ? s('server.fail') : String((err as Error).message ?? err);
    els.ytStatus.textContent = s('server.error', { msg });
  } finally {
    els.serverAuto.disabled = false;
  }
});

// ---------- Live drawing: timeline + coach preview ----------

function drawTimeline(): void {
  const cv = els.timeline;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(cv.clientWidth * dpr);
  const h = Math.round(cv.clientHeight * dpr);
  if (!w || !h) return;
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const ctx = timelineCtx;
  const d = mediaDuration();
  ctx.clearRect(0, 0, w, h);
  if (d <= 0) return;
  const x = (t: number) => (t / d) * w;
  const c = readThemeColors();

  // Trimmed-out areas
  const ts = Number(els.trimStart.value) || 0;
  const te = Number(els.trimEnd.value) || d;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, x(ts), h);
  ctx.fillRect(x(te), 0, w - x(te), h);

  // Motion energy
  if (st.energy.length) {
    const max = Math.max(...st.energy.map((p) => p.e)) || 1;
    ctx.fillStyle = c.accent2;
    ctx.globalAlpha = 0.7;
    const bw = Math.max(1, (w / d) * (1 / 15));
    for (const p of st.energy) {
      const bh = (p.e / max) * (h - 6);
      ctx.fillRect(x(p.t), h - bh, bw, bh);
    }
    ctx.globalAlpha = 1;
  }

  // Move markers
  for (const cand of st.cands) {
    ctx.fillStyle = cand.include ? '#ff9a3d' : 'rgba(255,255,255,0.25)';
    ctx.fillRect(x(cand.t) - dpr, 0, 2 * dpr, h);
  }

  // Playhead
  ctx.fillStyle = '#fff';
  ctx.fillRect(x(mediaTime()) - dpr, 0, 2 * dpr, h);
}

els.timeline.addEventListener('click', (e) => {
  const d = mediaDuration();
  if (!d) return;
  const rect = els.timeline.getBoundingClientRect();
  mediaSeek(((e.clientX - rect.left) / rect.width) * d);
});

function nearestFrame(t: number): Frame | null {
  let best: Frame | null = null;
  for (const f of st.frames) if (!best || Math.abs(f.t - t) < Math.abs(best.t - t)) best = f;
  return best && Math.abs(best.t - t) < 0.2 ? best : null;
}

function drawCoach(): void {
  const cv = els.coach;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(cv.clientWidth * dpr);
  const h = Math.round(cv.clientHeight * dpr);
  if (!w || !h) return;
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const c = readThemeColors();
  if (!st.preview) {
    coachCtx.clearRect(0, 0, w, h);
    return;
  }
  const g = grid();
  const beat = FIRST_MOVE_BEAT + ((mediaTime() - g.firstMove) * g.bpm) / 60;
  // Ghost: the raw tracked pose at this moment (before choosing moves).
  const f = nearestFrame(mediaTime());
  const ghost = f ? [{ angles: g.swapSides ? f.angles : mirrorPose(f.angles), color: c.player1 }] : [];
  drawCoachPanel(
    coachCtx,
    st.preview,
    beat,
    { coach: c.accent, coachGlow: c.accent, muted: c.muted, accent: c.accent2 },
    ghost,
  );
}

function updateRecOverlay(): void {
  if (!st.recording) return;
  const t = st.song.time();
  const beat = (t * st.recording.bpm) / 60;
  const left = Math.ceil(FIRST_MOVE_BEAT - beat);
  els.recOverlay.textContent = left > 0 ? s('rec.countIn', { n: Math.max(1, left) }) : s('rec.dance');
}

function loop(): void {
  requestAnimationFrame(loop);
  if (!els.timeline.hidden) drawTimeline();
  drawCoach();
  updateRecOverlay();
  recordDanceAlongFrame();
  watchFrame();
}

// ---------- Boot ----------

els.langToggle.addEventListener('click', () => {
  setLang(getLang() === 'en' ? 'tr' : 'en');
  applyAll();
});

function applyAll(): void {
  applyStudioStrings();
  els.dancerStatus.textContent = s(st.target ? 'dancer.picked' : 'dancer.autoStatus');
  els.langToggle.textContent = getLang() === 'en' ? 'TR' : 'EN';
  populateMusicSelects();
  renderMine();
  if (st.frames.length) recompute();
}

// Dev-only handle for debugging in the console (stripped from production builds).
if (import.meta.env.DEV) Object.assign(window, { __studio: st });

applyTheme('neon');
applyAll();
requestAnimationFrame(loop);
