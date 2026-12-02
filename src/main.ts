import './style.css';
import { CameraError, startCamera, stopCamera } from './camera/camera';
import { applyTranslations, getLang, onLangChange, setLang, t, type MessageKey } from './i18n';
import { isFullBodyVisible, type Pose } from './pose/landmarks';
import { PoseTracker, type ModelVariant } from './pose/tracker';
import { drawMirroredVideo, drawPlayerLabel, drawSkeleton } from './render/skeleton';
import { loadPref, savePref } from './ui/prefs';
import { applyTheme, initialTheme, readThemeColors, type Theme, type ThemeColors } from './ui/theme';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const els = {
  startScreen: $('#start-screen'),
  stage: $('#stage'),
  startBtn: $<HTMLButtonElement>('#start-btn'),
  stopBtn: $<HTMLButtonElement>('#stop-btn'),
  startError: $('#start-error'),
  video: $<HTMLVideoElement>('#cam'),
  canvas: $<HTMLCanvasElement>('#view'),
  status: $('#status'),
  fps: $('#hud-fps'),
  people: $('#hud-people'),
  delegate: $('#hud-delegate'),
  rotateHint: $('#rotate-hint'),
  themeSelect: $<HTMLSelectElement>('#theme-select'),
  modelSelect: $<HTMLSelectElement>('#model-select'),
  langToggle: $<HTMLButtonElement>('#lang-toggle'),
  playerButtons: document.querySelectorAll<HTMLButtonElement>('[data-players]'),
};

const ctx = els.canvas.getContext('2d')!;

const state = {
  players: loadPref('players') === '2' ? 2 : 1,
  model: (loadPref('model') === 'full' ? 'full' : 'lite') as ModelVariant,
  theme: initialTheme(),
  colors: null as ThemeColors | null,
  stream: null as MediaStream | null,
  tracker: null as PoseTracker | null,
  running: false,
  busy: false,
  rafId: 0,
  lastVideoTime: -1,
  frames: 0,
  fpsWindowStart: 0,
  statusKey: '' as MessageKey | '',
};

// ---------- UI setup ----------

function renderControls(): void {
  els.playerButtons.forEach((b) =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.players) === state.players)),
  );
  els.themeSelect.value = state.theme;
  els.modelSelect.value = state.model;
  els.langToggle.textContent = getLang() === 'en' ? 'TR' : 'EN';
  els.langToggle.title = t('controls.language');
}

function setStatus(key: MessageKey | ''): void {
  if (key === state.statusKey) return;
  state.statusKey = key;
  els.status.textContent = key ? t(key) : '';
  els.status.dataset.ok = String(key === 'status.ready' || key === 'status.bothReady');
}

function updateRotateHint(): void {
  const portrait = window.matchMedia('(orientation: portrait)').matches;
  els.rotateHint.hidden = !(state.running && state.players === 2 && portrait);
}

function showError(err: unknown): void {
  const key: MessageKey =
    err instanceof CameraError ? (`error.${err.kind}` as MessageKey) : 'error.model';
  console.error(err);
  els.startError.textContent = t(key);
  els.startError.dataset.key = key;
  els.startError.hidden = false;
}

els.playerButtons.forEach((btn) =>
  btn.addEventListener('click', async () => {
    state.players = Number(btn.dataset.players);
    savePref('players', String(state.players));
    renderControls();
    updateRotateHint();
    state.statusKey = '';
    if (state.tracker) await state.tracker.setNumPoses(state.players);
  }),
);

els.themeSelect.addEventListener('change', () => {
  state.theme = els.themeSelect.value as Theme;
  applyTheme(state.theme);
  state.colors = readThemeColors();
});

els.modelSelect.addEventListener('change', async () => {
  state.model = els.modelSelect.value as ModelVariant;
  savePref('model', state.model);
  if (!state.tracker) return;
  // Swap the model while running.
  state.busy = true;
  const old = state.tracker;
  try {
    state.tracker = await PoseTracker.create(state.model, state.players);
    old.close();
    els.delegate.textContent = `${state.model} · ${state.tracker.delegate}`;
  } catch (err) {
    console.error(err);
    state.tracker = old;
  } finally {
    state.busy = false;
  }
});

els.langToggle.addEventListener('click', () => setLang(getLang() === 'en' ? 'tr' : 'en'));

onLangChange(() => {
  renderControls();
  const key = state.statusKey;
  state.statusKey = '';
  setStatus(key);
  const errKey = els.startError.dataset.key as MessageKey | undefined;
  if (errKey && !els.startError.hidden) els.startError.textContent = t(errKey);
});

window.matchMedia('(orientation: portrait)').addEventListener('change', updateRotateHint);

// ---------- Start / stop ----------

els.startBtn.addEventListener('click', start);
els.stopBtn.addEventListener('click', stop);

async function start(): Promise<void> {
  els.startError.hidden = true;
  els.startBtn.disabled = true;
  els.startBtn.textContent = t('start.loading');
  try {
    // Ask for the camera first so the permission prompt appears right away.
    state.stream = await startCamera(els.video);
    state.tracker ??= await PoseTracker.create(state.model, state.players);
    els.delegate.textContent = `${state.model} · ${state.tracker.delegate}`;
  } catch (err) {
    stopCamera(state.stream);
    state.stream = null;
    showError(err);
    els.startBtn.disabled = false;
    els.startBtn.textContent = t('start.button');
    return;
  }

  els.startBtn.disabled = false;
  els.startBtn.textContent = t('start.button');
  els.startScreen.hidden = true;
  els.stage.hidden = false;
  state.colors = readThemeColors();
  state.running = true;
  state.lastVideoTime = -1;
  state.fpsWindowStart = performance.now();
  state.frames = 0;
  updateRotateHint();
  state.rafId = requestAnimationFrame(frame);
}

function stop(): void {
  state.running = false;
  cancelAnimationFrame(state.rafId);
  stopCamera(state.stream);
  state.stream = null;
  els.video.srcObject = null;
  els.stage.hidden = true;
  els.startScreen.hidden = false;
  setStatus('');
  updateRotateHint();
}

// ---------- Render loop ----------

function frame(now: number): void {
  if (!state.running) return;
  state.rafId = requestAnimationFrame(frame);

  const { video, canvas } = els;
  if (!video.videoWidth || state.busy || !state.tracker) return;
  if (video.currentTime === state.lastVideoTime) return;
  state.lastVideoTime = video.currentTime;

  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }

  const poses = state.tracker.detect(video, now).slice(0, state.players);

  drawMirroredVideo(ctx, video, 0.45);
  const colors = state.colors ?? readThemeColors();
  poses.forEach((pose, i) => {
    const color = i === 0 ? colors.player1 : colors.player2;
    const glow = i === 0 ? colors.glow1 : colors.glow2;
    drawSkeleton(ctx, pose, { color, glow, lineWidth: 8 });
    if (state.players === 2) drawPlayerLabel(ctx, pose, `P${i + 1}`, color);
  });

  updateHud(now, poses);
}

function updateHud(now: number, poses: Pose[]): void {
  state.frames++;
  const elapsed = now - state.fpsWindowStart;
  if (elapsed >= 500) {
    els.fps.textContent = String(Math.round((state.frames * 1000) / elapsed));
    state.frames = 0;
    state.fpsWindowStart = now;
  }
  els.people.textContent = String(poses.length);

  if (poses.length === 0) return setStatus('status.noPerson');
  if (!poses.every(isFullBodyVisible)) return setStatus('status.stepBack');
  if (state.players === 2 && poses.length < 2) return setStatus('status.waitingP2');
  setStatus(state.players === 2 ? 'status.bothReady' : 'status.ready');
}

// ---------- Boot ----------

applyTheme(state.theme);
applyTranslations();
renderControls();
