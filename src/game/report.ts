import type { GameSession } from './session';

export interface ReportContext {
  version: string;
  difficulty: string;
  model: string;
  delegate: string;
}

const signed = (ms: number) => `${ms > 0 ? '+' : ''}${ms} ms`;

/**
 * Plain-text summary of a play-through that testers can paste into a chat.
 * Contains device/browser info the tester chooses to share. Nothing is sent
 * anywhere automatically.
 */
export function buildReport(session: GameSession, ctx: ReportContext): string {
  const fps = session.fps;
  const avgFps = fps.length ? Math.round(fps.reduce((a, b) => a + b, 0) / fps.length) : 0;
  const minFps = fps.length ? Math.min(...fps) : 0;
  const orientation = window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape';
  const r = session.routine;

  const lines = [
    'Kıpır playtest report',
    `Version: ${ctx.version}`,
    `Date: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    `Routine: ${r.title.en} (${r.bpm} BPM, ${r.moves.length} moves)`,
    `Players: ${session.judges.length} · Difficulty: ${ctx.difficulty} · Timing offset: ${signed(session.settings.offsetMs)}`,
    `Model: ${ctx.model} · ${ctx.delegate} · FPS avg ${avgFps}, min ${minFps}`,
    `Screen: ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x · ${orientation}`,
    `Browser: ${navigator.userAgent}`,
  ];

  session.judges.forEach((j, i) => {
    const timing = j.timingMs;
    lines.push(
      `P${i + 1}: ${j.score} pts · ${j.stars}/5 stars · ${Math.round(j.accuracy * 100)}% · ` +
        `perfect ${j.counts.perfect} / great ${j.counts.great} / ok ${j.counts.ok} / miss ${j.counts.miss} · ` +
        `max combo ${j.maxCombo} · timing ${timing === null ? 'n/a' : signed(timing)}`,
    );
  });

  lines.push('', 'Notes (what felt fair / unfair, any moves that never scored):', '');
  return lines.join('\n');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
