// Small per-device preferences. Storage can be unavailable (private mode,
// blocked site data), so every access is guarded and defaults always work.
const PREFIX = 'dance-just:';

export function loadPref(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function savePref(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    /* ignore */
  }
}
