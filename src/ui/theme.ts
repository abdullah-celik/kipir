import { loadPref, savePref } from './prefs';

/** Routines choose a theme: generic tracks use "neon", traditional ones "folk-neon". */
export type Theme = 'neon' | 'folk-neon';

export interface ThemeColors {
  player1: string;
  player2: string;
  glow1: string;
  glow2: string;
}

export function initialTheme(): Theme {
  return loadPref('theme') === 'folk-neon' ? 'folk-neon' : 'neon';
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  savePref('theme', theme);
}

/** Reads the skeleton colours from CSS custom properties of the active theme. */
export function readThemeColors(): ThemeColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    player1: v('--player1'),
    player2: v('--player2'),
    glow1: v('--player1-glow'),
    glow2: v('--player2-glow'),
  };
}
