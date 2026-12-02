import { LEAD_IN_BARS, MUSIC_PRESETS, buildSong, type MusicPreset } from '../audio/presets';
import type { Theme } from '../ui/theme';
import { loadPref, savePref } from '../ui/prefs';
import { SEGMENTS, type Move, type PoseAngles, type Routine, type Segment, type YouTubeLink } from './types';

/**
 * Portable routine format: what the Routine Studio exports and what can be
 * dropped into src/routine/data/ or saved on the device. Music is described
 * by a preset and generated, so a file never contains audio.
 */
export interface RoutineFile {
  format: 'kipir-routine';
  version: 1;
  id: string;
  title: { en: string; tr: string };
  level: 1 | 2 | 3;
  bpm: number;
  theme: Theme;
  music: MusicPreset;
  /** Beats are counted from song start; the first move is at FIRST_MOVE_BEAT. */
  moves: Move[];
  credits: string;
  source?: { url?: string; author?: string; license: string };
  createdAt?: string;
  /** Dance-along routine: plays over this YouTube video (music preset unused). */
  youtube?: YouTubeLink;
}

export const BEATS_PER_BAR = 4;
export const FIRST_MOVE_BEAT = LEAD_IN_BARS * BEATS_PER_BAR;

export function routineFromFile(f: RoutineFile, custom = false): Routine {
  const lastBeat = f.moves.length ? Math.max(...f.moves.map((m) => m.beat)) : FIRST_MOVE_BEAT;
  const bodyBars = Math.ceil((lastBeat - FIRST_MOVE_BEAT + 1) / BEATS_PER_BAR);
  return {
    id: f.id,
    title: f.title,
    level: f.level,
    bpm: f.bpm,
    beatsPerBar: BEATS_PER_BAR,
    countInBeats: BEATS_PER_BAR,
    theme: f.theme,
    credits: f.credits,
    song: buildSong(f.music, bodyBars),
    moves: f.moves,
    custom,
    youtube: f.youtube,
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const num = (x: unknown, min: number, max: number) =>
  typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const str = (x: unknown, max = 200) => typeof x === 'string' && x.length <= max;

function validPose(x: unknown): PoseAngles | null {
  if (!isObj(x)) return null;
  const out: PoseAngles = {};
  for (const [k, v] of Object.entries(x)) {
    if (!SEGMENTS.includes(k as Segment) || !num(v, -360, 360)) return null;
    out[k as Segment] = v as number;
  }
  return Object.keys(out).length ? out : null;
}

/** Checks untrusted JSON (imported files, storage) and returns a clean copy. */
export function validateRoutineFile(x: unknown): RoutineFile | null {
  if (!isObj(x) || x.format !== 'kipir-routine' || x.version !== 1) return null;
  if (!str(x.id, 80) || !/^[a-z0-9-]+$/.test(x.id as string)) return null;
  const title = x.title;
  if (!isObj(title) || !str(title.en, 60) || !str(title.tr, 60)) return null;
  if (x.level !== 1 && x.level !== 2 && x.level !== 3) return null;
  if (!num(x.bpm, 50, 220)) return null;
  if (x.theme !== 'neon' && x.theme !== 'folk-neon') return null;
  if (!MUSIC_PRESETS.includes(x.music as MusicPreset)) return null;
  if (!Array.isArray(x.moves) || x.moves.length === 0 || x.moves.length > 600) return null;
  const moves: Move[] = [];
  for (const m of x.moves) {
    if (!isObj(m) || !num(m.beat, FIRST_MOVE_BEAT, 4000)) return null;
    const pose = validPose(m.pose);
    if (!pose) return null;
    const move: Move = { beat: m.beat as number, pose };
    if (m.weights !== undefined) {
      if (!isObj(m.weights)) return null;
      const w: Partial<Record<Segment, number>> = {};
      for (const [k, v] of Object.entries(m.weights)) {
        if (!SEGMENTS.includes(k as Segment) || !num(v, 0, 5)) return null;
        w[k as Segment] = v as number;
      }
      move.weights = w;
    }
    moves.push(move);
  }
  moves.sort((a, b) => a.beat - b.beat);
  let source: RoutineFile['source'];
  if (x.source !== undefined) {
    const s = x.source;
    if (!isObj(s) || !str(s.license, 80)) return null;
    if (s.url !== undefined && !str(s.url, 500)) return null;
    if (s.author !== undefined && !str(s.author, 120)) return null;
    source = {
      license: s.license as string,
      url: s.url as string | undefined,
      author: s.author as string | undefined,
    };
  }
  let youtube: YouTubeLink | undefined;
  if (x.youtube !== undefined) {
    const y = x.youtube;
    if (!isObj(y) || typeof y.videoId !== 'string' || !/^[\w-]{11}$/.test(y.videoId)) return null;
    if (!num(y.offset, -3600, 36000) || !num(y.start, 0, 36000)) return null;
    youtube = { videoId: y.videoId, offset: y.offset as number, start: y.start as number };
  }
  return {
    format: 'kipir-routine',
    version: 1,
    id: x.id as string,
    title: { en: title.en as string, tr: title.tr as string },
    level: x.level,
    bpm: x.bpm as number,
    theme: x.theme,
    music: x.music as MusicPreset,
    moves,
    credits: str(x.credits, 300) ? (x.credits as string) : '',
    source,
    createdAt: str(x.createdAt, 40) ? (x.createdAt as string) : undefined,
    youtube,
  };
}

// ---------- Routines saved on this device ----------

const STORE_KEY = 'customRoutines';

export function loadCustomRoutines(): RoutineFile[] {
  const raw = loadPref(STORE_KEY);
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.map(validateRoutineFile).filter((f): f is RoutineFile => f !== null);
  } catch {
    return [];
  }
}

export function saveCustomRoutine(f: RoutineFile): void {
  const list = loadCustomRoutines().filter((r) => r.id !== f.id);
  list.push(f);
  savePref(STORE_KEY, JSON.stringify(list));
}

export function deleteCustomRoutine(id: string): void {
  savePref(STORE_KEY, JSON.stringify(loadCustomRoutines().filter((r) => r.id !== id)));
}

export function slugify(s: string): string {
  const base = s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || 'routine';
}
