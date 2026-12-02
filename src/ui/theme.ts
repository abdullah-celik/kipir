import { loadPref, savePref } from './prefs';

/** Routines choose a theme: generic tracks use "neon", traditional ones "folk-neon". */
export type Theme = 'neon' | 'folk-neon';

export interface ThemeColors {
  player1: string;
  player2: string;
  glow1: string;
  glow2: string;
  accent: string;
  accent2: string;
  ok: string;
  text: string;
  muted: string;
  error: string;
}

export function initialTheme(): Theme {
  return loadPref('theme') === 'folk-neon' ? 'folk-neon' : 'neon';
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  savePref('theme', theme);
}

/** Reads the drawing colours from CSS custom properties of the active theme. */
export function readThemeColors(): ThemeColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    player1: v('--player1'),
    player2: v('--player2'),
    glow1: v('--player1-glow'),
    glow2: v('--player2-glow'),
    accent: v('--accent'),
    accent2: v('--accent-2'),
    ok: v('--ok'),
    text: v('--text'),
    muted: v('--muted'),
    error: v('--error'),
  };
}
