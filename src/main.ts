import './style.css';
import { renderSong } from './audio/synth';
import { SongPlayer } from './audio/player';
import { CameraError, startCamera, stopCamera } from './camera/camera';
import { buildReport, copyText } from './game/report';
import { GameSession } from './game/session';
import { drawLimbFeedback } from './render/feedback';
import { DIFFICULTIES, TOLERANCE, parseDifficulty, type Difficulty } from './scoring/difficulty';
import { applyTranslations, getLang, onLangChange, setLang, t, type MessageKey } from './i18n';
import { isFullBodyVisible, type Pose } from './pose/landmarks';
import { PoseTracker, type ModelVariant } from './pose/tracker';
import { allRoutines, findRoutine } from './routine/routines';
import type { PoseAngles, Routine } from './routine/types';
import { drawCoachPanel, drawUpcomingOverlay, type Ghost } from './render/coach';
import { YouTubeClock, YouTubeError, YouTubeVideo } from './youtube/youtube';
import type { SongClock } from './game/session';
import { getBest, recordScore } from './game/highscores';
import { poseToAngles } from './scoring/angles';
import { drawPopups } from './render/popups';
import { drawMirroredVideo, drawPlayerLabel, drawSkeleton } from './render/skeleton';
import type { Rating } from './scoring/judge';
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
  coach: $<HTMLCanvasElement>('#coach'),
  status: $('#status'),
  fps: $('#hud-fps'),
  people: $('#hud-people'),
  delegate: $('#hud-delegate'),
  rotateHint: $('#rotate-hint'),
  themeSelect: $<HTMLSelectElement>('#theme-select'),
  modelSelect: $<HTMLSelectElement>('#model-select'),
  langToggle: $<HTMLButtonElement>('#lang-toggle'),
  playerButtons: document.querySelectorAll<HTMLButtonElement>('[data-players]'),
  lobby: $('#lobby'),
  playBtn: $<HTMLButtonElement>('#play-btn'),
  lobbyError: $('#lobby-error'),
  routineList: $('#routine-list'),
  swapBtn: $<HTMLButtonElement>('#swap-btn'),
  ytWrap: $('#yt-wrap'),
  gameYt: $('#game-yt'),
  speedWrap: $('#speed-wrap'),
  speed: $<HTMLSelectElement>('#speed'),
  gameHud: $('#game-hud'),
  progressBar: $('#progress-bar'),
  scoreP2: $('.score.p2'),
  countdown: $('#countdown'),
  results: $('#results'),
  resultsBody: $('#results-body'),
  winner: $('#winner'),
  againBtn: $<HTMLButtonElement>('#again-btn'),
  backBtn: $<HTMLButtonElement>('#back-btn'),
  settingsBtn: $<HTMLButtonElement>('#settings-btn'),
  settings: $<HTMLDialogElement>('#settings'),
  difficultyButtons: document.querySelectorAll<HTMLButtonElement>('[data-difficulty]'),
  offsetRange: $<HTMLInputElement>('#offset-range'),
  offsetValue: $<HTMLOutputElement>('#offset-value'),
  offsetReset: $<HTMLButtonElement>('#offset-reset'),
  feedbackToggle: $<HTMLInputElement>('#feedback-toggle'),
  debugToggle: $<HTMLInputElement>('#debug-toggle'),
  hudDebug: $('#hud-debug'),
  appVersion: $('#app-version'),
  timingTip: $('#timing-tip'),
  timingText: $('#timing-text'),
  timingApply: $<HTMLButtonElement>('#timing-apply'),
  reportBtn: $<HTMLButtonElement>('#report-btn'),
  reportStatus: $('#report-status'),
};

const ctx = els.canvas.getContext('2d')!;
const coachCtx = els.coach.getContext('2d')!;

type Phase = 'start' | 'lobby' | 'playing' | 'results';

const state = {
  phase: 'start' as Phase,
  players: loadPref('players') === '2' ? 2 : 1,
  model: (loadPref('model') === 'full' ? 'full' : 'lite') as ModelVariant,
  theme: initialTheme(),
  colors: null as ThemeColors | null,
  stream: null as MediaStream | null,
  tracker: null as PoseTracker | null,
  routine: findRoutine(loadPref('routine')) as Routine,
  songs: new Map<string, AudioBuffer>(),
  songJobs: new Map<string, Promise<AudioBuffer>>(),
  layout: (loadPref('layout') === 'camera' ? 'camera' : 'coach') as 'coach' | 'camera',
  playerAngles: [] as PoseAngles[],
  newBest: [] as boolean[],
  /** Player for the selected dance-along routine's YouTube video. */
  yt: null as YouTubeVideo | null,
  ytLoading: null as string | null,
  ytError: null as MessageKey | null,
  song: new SongPlayer(),
  session: null as GameSession | null,
  poses: [] as Pose[],
  busy: false,
  rafId: 0,
  lastVideoTime: -1,
  frames: 0,
  fpsWindowStart: 0,
  statusKey: '' as MessageKey | '',
  countdownText: '',
  difficulty: parseDifficulty(loadPref('difficulty')) as Difficulty,
  offsetMs: clampOffset(Number(loadPref('offsetMs') ?? 0)),
  feedback: loadPref('feedback') !== '0',
  debug: loadPref('debug') === '1',
  suggestedOffset: null as number | null,
};

function clampOffset(ms: number): number {
  return Number.isFinite(ms) ? Math.max(-300, Math.min(400, Math.round(ms / 10) * 10)) : 0;
}

const signedMs = (ms: number) => `${ms > 0 ? '+' : ''}${ms} ms`;

// ---------- Helpers ----------

function colors(): ThemeColors {
  return (state.colors ??= readThemeColors());
}

function ratingColor(r: Rating): string {
  const c = colors();
  return r === 'perfect' ? c.ok : r === 'great' ? c.accent2 : r === 'ok' ? c.text : c.error;
}

function setPhase(phase: Phase): void {
  state.phase = phase;
  const inStage = phase !== 'start';
  els.startScreen.hidden = inStage;
  els.stage.hidden = !inStage;
  els.lobby.hidden = phase !== 'lobby';
  els.status.hidden = phase !== 'lobby';
  els.gameHud.hidden = phase !== 'playing';
  els.coach.hidden = phase === 'start';
  els.results.hidden = phase !== 'results';
  els.countdown.hidden = phase !== 'playing';
  els.scoreP2.hidden = state.players < 2;
  els.playerButtons.forEach((b) => (b.disabled = phase === 'playing'));
  els.settingsBtn.disabled = phase === 'playing';
  const yt = !!state.routine.youtube && phase !== 'start';
  els.stage.classList.toggle('yt', yt);
  els.ytWrap.hidden = !yt;
  els.speedWrap.hidden = !state.routine.youtube;
  els.hudDebug.hidden = !state.debug;
  updateRotateHint();
}

function renderControls(): void {
  els.playerButtons.forEach((b) =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.players) === state.players)),
  );
  els.themeSelect.value = state.theme;
  els.modelSelect.value = state.model;
  els.langToggle.textContent = getLang() === 'en' ? 'TR' : 'EN';
  els.langToggle.title = t('controls.language');
  const yt = state.routine.youtube;
  const ready = yt ? state.yt?.videoId === yt.videoId && !state.ytLoading : state.songs.has(state.routine.id);
  els.playBtn.textContent = ready ? t('lobby.play') : t(yt ? 'lobby.loadingVideo' : 'lobby.preparing');
  els.playBtn.disabled = !ready;
  renderRoutineList();
  els.difficultyButtons.forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.difficulty === state.difficulty)),
  );
  els.offsetRange.value = String(state.offsetMs);
  els.offsetValue.textContent = signedMs(state.offsetMs);
  els.feedbackToggle.checked = state.feedback;
  els.debugToggle.checked = state.debug;
  els.hudDebug.hidden = !state.debug;
}

function setOffset(ms: number): void {
  state.offsetMs = clampOffset(ms);
  savePref('offsetMs', String(state.offsetMs));
  renderControls();
}

function renderRoutineList(): void {
  const lang = getLang();
  els.routineList.replaceChildren(
    ...allRoutines().map((r) => {
      const best = getBest(r.id, state.difficulty);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `routine-card theme-${r.theme}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(r.id === state.routine.id));
      btn.disabled = state.phase === 'playing';
      const level = '●'.repeat(r.level) + '○'.repeat(3 - r.level);
      btn.innerHTML = `
        <strong></strong>
        ${r.custom ? `<span class="mine-badge">${t('lobby.mine')}</span>` : ''}
        ${r.youtube ? `<span class="mine-badge yt">${t('lobby.youtube')}</span>` : ''}
        <span class="meta"><span class="level" title="${t('lobby.level')}">${level}</span> · ${r.bpm} BPM</span>
        <span class="best"></span>`;
      btn.querySelector('strong')!.textContent = r.title[lang];
      btn.querySelector('.best')!.textContent = best
        ? `${t('lobby.best')}: ${best.score.toLocaleString(lang)} ${'★'.repeat(best.stars)}`
        : t('lobby.noBest');
      btn.addEventListener('click', () => selectRoutine(r));
      return btn;
    }),
  );
}

function selectRoutine(r: Routine): void {
  if (state.phase === 'playing') return;
  state.routine = r;
  savePref('routine', r.id);
  applyActiveTheme(r.theme);
  state.theme = r.theme;
  prepareSong(r);
  renderControls();
  setPhase(state.phase);
}

function applyLayout(): void {
  const coachMain = state.layout === 'coach';
  els.coach.classList.toggle('main', coachMain);
  els.coach.classList.toggle('pip', !coachMain);
  els.canvas.classList.toggle('main', !coachMain);
  els.canvas.classList.toggle('pip', coachMain);
  els.ytWrap.classList.toggle('main', coachMain);
  els.ytWrap.classList.toggle('pip', !coachMain);
}

function swapLayout(): void {
  state.layout = state.layout === 'coach' ? 'camera' : 'coach';
  savePref('layout', state.layout);
  applyLayout();
}

function setStatus(key: MessageKey | ''): void {
  if (key === state.statusKey) return;
  state.statusKey = key;
  els.status.textContent = key ? t(key) : '';
  els.status.dataset.ok = String(key === 'status.ready' || key === 'status.bothReady');
}

function updateRotateHint(): void {
  const portrait = window.matchMedia('(orientation: portrait)').matches;
  els.rotateHint.hidden = !(state.phase !== 'start' && state.players === 2 && portrait);
}

function showError(target: HTMLElement, key: MessageKey, err?: unknown): void {
  if (err) console.error(err);
  target.textContent = t(key);
  target.dataset.key = key;
  target.hidden = false;
}

function applyActiveTheme(theme: Theme): void {
  applyTheme(theme);
  state.colors = readThemeColors();
}

// ---------- Controls ----------

els.playerButtons.forEach((btn) =>
  btn.addEventListener('click', async () => {
    state.players = Number(btn.dataset.players);
    savePref('players', String(state.players));
    renderControls();
    setPhase(state.phase);
    state.statusKey = '';
    if (state.tracker) await state.tracker.setNumPoses(state.players);
  }),
);

els.themeSelect.addEventListener('change', () => {
  state.theme = els.themeSelect.value as Theme;
  applyActiveTheme(state.theme);
});

els.modelSelect.addEventListener('change', async () => {
  state.model = els.modelSelect.value as ModelVariant;
  savePref('model', state.model);
  if (!state.tracker) return;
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

els.settingsBtn.addEventListener('click', () => els.settings.showModal());
els.swapBtn.addEventListener('click', swapLayout);
for (const view of [els.canvas, els.coach]) {
  view.addEventListener('click', () => {
    if (view.classList.contains('pip')) swapLayout();
  });
}
els.settings.addEventListener('click', (e) => {
  if (e.target === els.settings) els.settings.close(); // click on backdrop
});

els.difficultyButtons.forEach((btn) =>
  btn.addEventListener('click', () => {
    const d = btn.dataset.difficulty as Difficulty;
    if (!DIFFICULTIES.includes(d)) return;
    state.difficulty = d;
    savePref('difficulty', d);
    renderControls();
  }),
);

els.offsetRange.addEventListener('input', () => setOffset(Number(els.offsetRange.value)));
els.offsetReset.addEventListener('click', () => setOffset(0));

els.feedbackToggle.addEventListener('change', () => {
  state.feedback = els.feedbackToggle.checked;
  savePref('feedback', state.feedback ? '1' : '0');
});

els.debugToggle.addEventListener('change', () => {
  state.debug = els.debugToggle.checked;
  savePref('debug', state.debug ? '1' : '0');
  renderControls();
});

els.timingApply.addEventListener('click', () => {
  if (state.suggestedOffset === null) return;
  setOffset(state.suggestedOffset);
  els.timingText.textContent = t('results.timingApplied', { ms: signedMs(state.offsetMs) });
  els.timingApply.hidden = true;
});

els.reportBtn.addEventListener('click', async () => {
  if (!state.session) return;
  const report = buildReport(state.session, {
    version: __APP_VERSION__,
    difficulty: state.difficulty,
    model: state.model,
    delegate: state.tracker?.delegate ?? '?',
  });
  const ok = await copyText(report);
  if (ok) {
    els.reportStatus.textContent = t('results.copied');
  } else {
    // Fallback: show the text so it can be selected by hand.
    els.reportStatus.textContent = t('results.copyFailed');
    const pre = document.createElement('pre');
    pre.className = 'report-text';
    pre.textContent = report;
    els.reportStatus.append(pre);
  }
});

onLangChange(() => {
  renderControls();
  const key = state.statusKey;
  state.statusKey = '';
  setStatus(key);
  for (const el of [els.startError, els.lobbyError]) {
    const errKey = el.dataset.key as MessageKey | undefined;
    if (errKey && !el.hidden) el.textContent = t(errKey);
  }
  if (state.phase === 'results') renderResults();
});

window.matchMedia('(orientation: portrait)').addEventListener('change', updateRotateHint);

// ---------- Camera start / stop ----------

els.startBtn.addEventListener('click', startCameraFlow);
els.stopBtn.addEventListener('click', () => {
  if (state.phase === 'playing' || state.phase === 'results') backToLobby();
  else stopCameraFlow();
});

async function startCameraFlow(): Promise<void> {
  els.startError.hidden = true;
  els.startBtn.disabled = true;
  els.startBtn.textContent = t('start.loading');
  prepareSong(state.routine);
  try {
    state.stream = await startCamera(els.video);
    state.tracker ??= await PoseTracker.create(state.model, state.players);
    els.delegate.textContent = `${state.model} · ${state.tracker.delegate}`;
  } catch (err) {
    stopCamera(state.stream);
    state.stream = null;
    showError(
      els.startError,
      err instanceof CameraError ? (`error.${err.kind}` as MessageKey) : 'error.model',
      err,
    );
    els.startBtn.disabled = false;
    els.startBtn.textContent = t('start.button');
    return;
  }

  els.startBtn.disabled = false;
  els.startBtn.textContent = t('start.button');
  state.lastVideoTime = -1;
  state.fpsWindowStart = performance.now();
  state.frames = 0;
  setPhase('lobby');
  cancelAnimationFrame(state.rafId);
  state.rafId = requestAnimationFrame(frame);
}

function stopCameraFlow(): void {
  state.yt?.pause();
  cancelAnimationFrame(state.rafId);
  stopCamera(state.stream);
  state.stream = null;
  els.video.srcObject = null;
  state.poses = [];
  state.playerAngles = [];
  setStatus('');
  setPhase('start');
}

// ---------- Music ----------

function prepareSong(routine: Routine): void {
  if (routine.youtube) {
    void prepareYouTube(routine);
    return;
  }
  if (state.songJobs.has(routine.id)) return;
  const job = renderSong(routine);
  state.songJobs.set(routine.id, job);
  job
    .then((buffer) => {
      state.songs.set(routine.id, buffer);
      renderControls();
    })
    .catch((err) => {
      state.songJobs.delete(routine.id);
      showError(els.lobbyError, 'error.audio', err);
    });
}

/** Loads the routine's YouTube video into the stage (reused while it stays selected). */
async function prepareYouTube(routine: Routine): Promise<void> {
  const id = routine.youtube!.videoId;
  if (state.yt?.videoId === id || state.ytLoading === id) return;
  state.yt?.destroy();
  state.yt = null;
  state.ytLoading = id;
  els.lobbyError.hidden = true;
  renderControls();
  try {
    const video = await YouTubeVideo.create(els.gameYt, id);
    if (state.ytLoading !== id) {
      video.destroy(); // another routine was chosen meanwhile
      return;
    }
    state.yt = video;
    video.seek(routine.youtube!.start);
    video.onError((err) => showError(els.lobbyError, err.embedBlocked ? 'error.ytBlocked' : 'error.ytFailed', err));
  } catch (err) {
    showError(
      els.lobbyError,
      err instanceof YouTubeError && err.embedBlocked ? 'error.ytBlocked' : 'error.ytFailed',
      err,
    );
  } finally {
    if (state.ytLoading === id) state.ytLoading = null;
    renderControls();
  }
}

// ---------- Game flow ----------

els.playBtn.addEventListener('click', startGame);
els.againBtn.addEventListener('click', startGame);
els.backBtn.addEventListener('click', backToLobby);

async function startGame(): Promise<void> {
  const routine = state.routine;
  els.lobbyError.hidden = true;
  state.session?.stop();
  applyActiveTheme(routine.theme);
  els.themeSelect.value = routine.theme;
  state.theme = routine.theme;

  let clock: SongClock;
  if (routine.youtube) {
    // Dance-along: the YouTube video is the music and the clock.
    const video = state.yt;
    if (!video || video.videoId !== routine.youtube.videoId) return;
    video.seek(routine.youtube.start);
    video.setRate(Number(els.speed.value) || 1);
    video.play();
    clock = new YouTubeClock(video, routine.youtube.offset);
  } else {
    const buffer = state.songs.get(routine.id);
    if (!buffer) return;
    try {
      await state.song.play(buffer);
    } catch (err) {
      showError(els.lobbyError, 'error.audio', err);
      return;
    }
    clock = state.song;
  }
  state.session = new GameSession(routine, state.players, clock, {
    tolerance: TOLERANCE[state.difficulty],
    offsetMs: state.offsetMs,
  });
  state.countdownText = '';
  setPhase('playing');
}

function backToLobby(): void {
  state.session?.stop();
  state.session = null;
  state.statusKey = '';
  setPhase('lobby');
  renderControls(); // refresh best scores on the routine cards
}

function finishGame(): void {
  state.yt?.pause();
  const session = state.session;
  if (session) {
    state.newBest = session.judges.map((j) =>
      recordScore(session.routine.id, state.difficulty, j.score, j.stars),
    );
  }
  renderResults();
  setPhase('results');
}

function renderResults(): void {
  const session = state.session;
  if (!session) return;
  const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
  els.resultsBody.innerHTML = session.judges
    .map((j, i) => {
      const counts = (['perfect', 'great', 'ok', 'miss'] as Rating[])
        .map(
          (r) =>
            `<li><span style="color:${ratingColor(r)}">${t(`rating.${r}` as MessageKey)}</span><b>${j.counts[r]}</b></li>`,
        )
        .join('');
      return `
        <section class="result p${i + 1}">
          ${session.judges.length > 1 ? `<h3>${t('results.player')} ${i + 1}</h3>` : ''}
          <div class="stars" aria-label="${j.stars}/5">${stars(j.stars)}</div>
          <div class="big-score">${j.score.toLocaleString(getLang())}</div>
          ${state.newBest[i] ? `<div class="new-best">${t('results.newBest')}</div>` : ''}
          <ul class="counts">${counts}</ul>
          <p class="muted">${t('results.accuracy')}: ${Math.round(j.accuracy * 100)}% · ${t('results.maxCombo')}: ${j.maxCombo}</p>
        </section>`;
    })
    .join('');

  // Timing tip: the median delay between the beat and the player's best match
  // suggests a better offset (camera + processing lag differ per device).
  els.reportStatus.textContent = '';
  const timings = session.judges.map((j) => j.timingMs).filter((m): m is number => m !== null);
  state.suggestedOffset = null;
  els.timingTip.hidden = true;
  if (timings.length) {
    const avg = Math.round(timings.reduce((a, b) => a + b, 0) / timings.length);
    if (Math.abs(avg) >= 40) {
      const suggested = clampOffset(session.settings.offsetMs + avg);
      els.timingText.textContent = t(avg > 0 ? 'results.timingLate' : 'results.timingEarly', {
        ms: Math.abs(avg),
      });
      if (suggested !== state.offsetMs) {
        state.suggestedOffset = suggested;
        els.timingApply.textContent = t('results.timingApply', { ms: signedMs(suggested) });
        els.timingApply.hidden = false;
      } else {
        els.timingApply.hidden = true;
      }
      els.timingTip.hidden = false;
    }
  }

  if (session.judges.length === 2) {
    const [a, b] = session.judges.map((j) => j.score);
    els.winner.textContent = t(a > b ? 'results.p1wins' : b > a ? 'results.p2wins' : 'results.tie');
    els.winner.hidden = false;
  } else {
    els.winner.hidden = true;
  }
}

// ---------- Render loop ----------

function frame(now: number): void {
  state.rafId = requestAnimationFrame(frame);
  const { video, canvas } = els;
  if (!video.videoWidth || state.busy || !state.tracker) return;

  if (video.currentTime !== state.lastVideoTime) {
    state.lastVideoTime = video.currentTime;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    state.poses = state.tracker.detect(video, now).slice(0, state.players);
    state.playerAngles = state.poses.map((p) => poseToAngles(p, canvas.width, canvas.height));
    updateFps(now);
  }

  const session = state.phase === 'playing' ? state.session : null;
  if (session && session.update(now, state.poses, canvas.width, canvas.height)) {
    finishGame();
  }

  // Camera + skeletons
  drawMirroredVideo(ctx, video, 0.45);
  const c = colors();
  state.poses.forEach((pose, i) => {
    const color = i === 0 ? c.player1 : c.player2;
    const glow = i === 0 ? c.glow1 : c.glow2;
    drawSkeleton(ctx, pose, { color, glow, lineWidth: 8 });
    if (state.players === 2) drawPlayerLabel(ctx, pose, `P${i + 1}`, color);
  });

  if (session && state.feedback) {
    const target = session.targetMove();
    if (target) {
      state.poses.forEach((pose, i) => {
        const angles = session.angles[i];
        if (angles) {
          drawLimbFeedback(ctx, pose, angles, target, session.settings.tolerance, {
            good: c.ok,
            close: '#ffd23d',
            off: c.error,
          });
        }
      });
    }
  }

  if (state.debug) {
    els.hudDebug.textContent = session
      ? `match ${session.judges.map((j) => Math.round(j.live * 100) + '%').join(' / ')} · ` +
        `t ${session.judgeTime.toFixed(2)}s · ${state.difficulty} · ${signedMs(state.offsetMs)}`
      : `${state.difficulty} · ${signedMs(state.offsetMs)} · v${__APP_VERSION__}`;
  }

  // In the lobby the coach stands still and previews the first moves.
  if (!els.coach.hidden) drawCoach(session ? session.beat : -1);

  if (session) {
    // Rating pop-ups go on whichever view is big.
    const label = (r: Rating) => t(`rating.${r}` as MessageKey);
    if (state.layout === 'camera') {
      drawPopups(ctx, session.popups, state.poses, state.players, now, label, ratingColor);
    } else {
      drawPopups(coachCtx, session.popups, [], state.players, now, label, ratingColor);
    }
    updateGameHud(session);
  }

  if (state.phase === 'lobby') updateLobbyStatus();
}

function drawCoach(beat: number): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(els.coach.clientWidth * dpr);
  const h = Math.round(els.coach.clientHeight * dpr);
  if (!w || !h) return;
  if (els.coach.width !== w || els.coach.height !== h) {
    els.coach.width = w;
    els.coach.height = h;
  }
  const c = colors();
  const ghosts: Ghost[] = state.playerAngles.map((angles, i) => ({
    angles,
    color: i === 0 ? c.player1 : c.player2,
  }));
  const coachColors = { coach: c.accent, coachGlow: c.accent, muted: c.muted, accent: c.accent2 };
  if (state.routine.youtube) {
    // The video is the coach; just show what's coming next.
    drawUpcomingOverlay(coachCtx, state.routine, beat, coachColors);
  } else {
    drawCoachPanel(coachCtx, state.routine, beat, coachColors, ghosts);
  }
}

function updateGameHud(session: GameSession): void {
  els.progressBar.style.width = `${(session.progress * 100).toFixed(1)}%`;
  session.judges.forEach((j, i) => {
    $(`#score-${i + 1}`).textContent = j.score.toLocaleString(getLang());
    $(`#combo-${i + 1}`).textContent = j.combo >= 3 ? `×${j.combo} ${t('game.combo')}` : '';
  });

  let text = '';
  if (state.routine.youtube) {
    // Dance-along: count down the last 3 seconds before the first move.
    const spb = 60 / state.routine.bpm;
    const left = state.routine.moves[0].beat * spb - session.time;
    // The video reports a stale time for a moment after seeking; skip that.
    const rate = state.yt?.playing && performance.now() - session.startedAt > 500 ? 1 : 0;
    if (rate && left > 0 && left <= 3) text = String(Math.ceil(left));
    else if (rate && left <= 0 && left > -0.6) text = t('game.go');
  } else {
    // Count-in: 3, 2, 1, Go! on the four click beats.
    const beat = Math.floor(session.beat);
    const countIn = state.routine.countInBeats;
    if (session.time >= 0 && beat < countIn) {
      const left = countIn - 1 - beat;
      text = left > 0 ? String(left) : t('game.go');
    }
  }
  if (text !== state.countdownText) {
    state.countdownText = text;
    els.countdown.textContent = text;
    els.countdown.classList.remove('pulse');
    if (text) {
      void els.countdown.offsetWidth; // restart the CSS animation
      els.countdown.classList.add('pulse');
    }
  }
}

function updateFps(now: number): void {
  state.frames++;
  const elapsed = now - state.fpsWindowStart;
  if (elapsed >= 500) {
    const fps = Math.round((state.frames * 1000) / elapsed);
    els.fps.textContent = String(fps);
    if (state.phase === 'playing') state.session?.fps.push(fps);
    state.frames = 0;
    state.fpsWindowStart = now;
  }
  els.people.textContent = String(state.poses.length);
}

function updateLobbyStatus(): void {
  const poses = state.poses;
  if (poses.length === 0) return setStatus('status.noPerson');
  if (!poses.every(isFullBodyVisible)) return setStatus('status.stepBack');
  if (state.players === 2 && poses.length < 2) return setStatus('status.waitingP2');
  setStatus(state.players === 2 ? 'status.bothReady' : 'status.ready');
}

// ---------- Boot ----------

// Dev-only handle for debugging in the console (stripped from production builds).
if (import.meta.env.DEV) Object.assign(window, { __kipir: state });

els.appVersion.textContent = __APP_VERSION__;
state.theme = state.routine.theme;
applyTheme(state.theme);
applyLayout();
applyTranslations();
renderControls();
setPhase('start');
