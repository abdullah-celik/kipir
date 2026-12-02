import en from './en.json';
import tr from './tr.json';
import { loadPref, savePref } from '../ui/prefs';

export type Lang = 'en' | 'tr';
export type MessageKey = keyof typeof en;

// tr.json must have exactly the same keys as en.json.
const dictionaries: Record<Lang, Record<MessageKey, string>> = { en, tr };

function detectLang(): Lang {
  const saved = loadPref('lang');
  if (saved === 'en' || saved === 'tr') return saved;
  return navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

let current: Lang = detectLang();
const listeners = new Set<() => void>();

/** Looks up a message; `{name}` placeholders are filled from `vars`. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  let s = dictionaries[current][key] ?? dictionaries.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  current = lang;
  savePref('lang', lang);
  applyTranslations();
  listeners.forEach((fn) => fn());
}

export function onLangChange(fn: () => void): void {
  listeners.add(fn);
}

/** Fills every element with a data-i18n="key" attribute. */
export function applyTranslations(root: ParentNode = document): void {
  document.documentElement.lang = current;
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n as MessageKey);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    const label = t(el.dataset.i18nTitle as MessageKey);
    el.title = label;
    el.setAttribute('aria-label', label);
  });
}
