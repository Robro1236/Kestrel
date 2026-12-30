import { createElement, Fragment, type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { load, save } from './storage';

// The app is written in English; src/es.ts maps each English string to Spanish. Anything missing shows in English.
export type Lang = 'en' | 'es';
type Vars = Record<string, string | number>;

let lang: Lang | null = null; // null until loadLang has looked
let es: Record<string, string> = {};
const listeners = new Set<() => void>();

export const getLang = (): Lang => lang ?? 'en';

// Spanish is its own download, so English visitors don't pay for it. dict: for tests, since jest can't run import().
export async function setLang(next: Lang, dict?: Record<string, string>): Promise<void> {
  if (dict) es = dict;
  else if (next === 'es' && !Object.keys(es).length) es = (await import('./es')).default;
  lang = next;
  if (Platform.OS === 'web' && typeof document !== 'undefined') document.documentElement.lang = next; // screen readers pick their voice from this
  listeners.forEach((f) => f());
}

// The choice made in the menu, else the phone's or browser's own language.
async function loadLang() {
  const device = (typeof navigator !== 'undefined' && navigator.language) || Intl.DateTimeFormat().resolvedOptions().locale;
  const want = (await load<Lang>('lang')) ?? (/^es\b/i.test(device) ? 'es' : 'en');
  await setLang(want).catch(() => setLang('en'));
}

export async function chooseLang(next: Lang): Promise<void> {
  await setLang(next);
  await save('lang', next);
}

// null until the language is known, so nothing flashes in the wrong one.
export function useLang(): Lang | null {
  useEffect(() => {
    if (!lang) loadLang();
  }, []);
  return useSyncExternalStore(
    (f) => (listeners.add(f), () => listeners.delete(f)),
    () => lang,
    () => lang,
  );
}

const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => String(vars[k] ?? m)) : s);

// Text the app wrote itself. The key is the whole English sentence, with {name} where a value goes.
export function t(en: string, vars?: Vars): string {
  if (lang !== 'es') return fill(en, vars);
  if (!Object.hasOwn(es, en)) console.warn(`No Spanish for: ${en}`);
  return fill(es[en] ?? en, vars);
}

// Text from a data source (a warning's name, a disaster type): translated when we know it, else as it came.
export const known = (s: string) => (lang === 'es' && Object.hasOwn(es, s) ? es[s] : s);

// t() with styled pieces inside the sentence: rich('Store {n}.', { n: <Text style={bold}>6</Text> }).
export const rich = (en: string, parts: Record<string, ReactNode>): ReactNode[] =>
  t(en).split(/\{(\w+)\}/).map((s, i) => createElement(Fragment, { key: i }, i % 2 ? parts[s] : s));
