import {
  APPEARANCE_ACCENTS,
  APPEARANCE_BACKGROUNDS,
  APPEARANCE_GLASS,
  APPEARANCE_MODES,
  APPEARANCE_MOTION,
  DEFAULT_APPEARANCE,
  type Appearance,
  type AppearanceAccent,
  type AppearanceBackground,
} from '@fittrackr/shared';

/**
 * Appearance (Round 4, Phase K): the choices, how they land on <html>, and the
 * script that lands them before first paint.
 *
 * The colours themselves are CSS (globals.css, "Appearance tokens"). This file
 * only knows enough to draw the swatches and to set `<meta name=theme-color>`
 * before the stylesheet is read.
 */

export const APPEARANCE_STORAGE_KEY = 'fittrackr-appearance';
/** Before Phase K: 'true' / 'false', absent = follow the system. */
const LEGACY_DARK_KEY = 'fittrackr-dark-mode';

export const BACKGROUND_META: Record<
  AppearanceBackground,
  { label: string; detail: string; /** [base, field 1, field 2] for the swatch tile */ swatch: [string, string, string]; themeColor: { light: string; dark: string } }
> = {
  aurora: { label: 'Aurora', detail: 'Indigo, emerald, pink', swatch: ['#070a14', '#6366f1', '#ec4899'], themeColor: { light: '#eef1fa', dark: '#070a14' } },
  ocean: { label: 'Ocean', detail: 'Deep blue, teal', swatch: ['#020b17', '#2563eb', '#14b8a6'], themeColor: { light: '#e9f3fc', dark: '#020b17' } },
  ember: { label: 'Ember', detail: 'Charcoal, orange, red', swatch: ['#0f0907', '#ea580c', '#dc2626'], themeColor: { light: '#f6f0ee', dark: '#0f0907' } },
  forest: { label: 'Forest', detail: 'Near-black green, moss', swatch: ['#060c07', '#4d7c0f', '#16a34a'], themeColor: { light: '#edf3ee', dark: '#060c07' } },
  graphite: { label: 'Graphite', detail: 'Neutral grey, lightest on battery', swatch: ['#0a0a0a', '#3a3a3c', '#2a2a2c'], themeColor: { light: '#f1f1f1', dark: '#0a0a0a' } },
  black: { label: 'True Black', detail: 'OLED black, always dark', swatch: ['#000000', '#000000', '#000000'], themeColor: { light: '#000000', dark: '#000000' } },
};

/** "Match background" resolves to the background's lead colour. */
export const MATCH_ACCENT: Record<AppearanceBackground, Exclude<AppearanceAccent, 'match'>> = {
  aurora: 'indigo',
  ocean: 'blue',
  ember: 'orange',
  forest: 'green',
  graphite: 'indigo',
  black: 'indigo',
};

/** Swatch colours (the dark-mode accent-500 from globals.css). */
export const ACCENT_META: Record<Exclude<AppearanceAccent, 'match'>, { label: string; color: string }> = {
  indigo: { label: 'Indigo', color: '#6366e6' },
  blue: { label: 'Blue', color: '#176ef3' },
  teal: { label: 'Teal', color: '#00b9a6' },
  green: { label: 'Green', color: '#46c63b' },
  amber: { label: 'Amber', color: '#f69e00' },
  orange: { label: 'Orange', color: '#fc7100' },
  pink: { label: 'Pink', color: '#d62d86' },
  red: { label: 'Red', color: '#e02b32' },
};

function pick<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Anything (localStorage, the server, a stale shape) → a complete, valid Appearance. */
export function normalizeAppearance(v: unknown): Appearance {
  const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_APPEARANCE;
  return {
    bg: pick(a.bg, APPEARANCE_BACKGROUNDS, d.bg),
    accent: pick(a.accent, APPEARANCE_ACCENTS, d.accent),
    glass: pick(a.glass, APPEARANCE_GLASS, d.glass),
    motion: pick(a.motion, APPEARANCE_MOTION, d.motion),
    mode: pick(a.mode, APPEARANCE_MODES, d.mode),
  };
}

export function sameAppearance(a: Appearance, b: Appearance) {
  return a.bg === b.bg && a.accent === b.accent && a.glass === b.glass && a.motion === b.motion && a.mode === b.mode;
}

/** What this device has stored, or null if nothing was ever chosen here. */
export function readStoredAppearance(): Appearance | null {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw) return normalizeAppearance(JSON.parse(raw));
    const legacy = localStorage.getItem(LEGACY_DARK_KEY);
    if (legacy !== null) return normalizeAppearance({ mode: legacy === 'true' ? 'dark' : 'light' });
  } catch {
    /* private mode, bad JSON: fall through */
  }
  return null;
}

export function storeAppearance(a: Appearance) {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(a));
    localStorage.removeItem(LEGACY_DARK_KEY);
  } catch {
    /* quota / private mode: the attributes still apply for this visit */
  }
}

export function systemPrefersDark() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** True Black is a dark-only ground; otherwise the mode decides. */
export function resolveDark(a: Appearance) {
  return a.bg === 'black' || a.mode === 'dark' || (a.mode === 'system' && systemPrefersDark());
}

/** Put an appearance on <html>: the four attributes, `.dark`, and the status-bar colour. */
export function applyAppearance(a: Appearance) {
  const root = document.documentElement;
  const dark = resolveDark(a);
  root.classList.toggle('dark', dark);
  root.dataset.bg = a.bg;
  root.dataset.accent = a.accent;
  root.dataset.glass = a.glass;
  root.dataset.motion = a.motion;
  root.style.colorScheme = dark ? 'dark' : 'light';
  const color = BACKGROUND_META[a.bg].themeColor[dark ? 'dark' : 'light'];
  // The tag is created by the boot script (not by Next's viewport export, which
  // would put its static colour back on every navigation).
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);
  // Native shell (Capacitor): match the status-bar text to the ground. No-op elsewhere.
  try {
    const bar = (window as any).Capacitor?.isNativePlatform?.() ? (window as any).Capacitor?.Plugins?.StatusBar : null;
    bar?.setStyle?.({ style: dark ? 'DARK' : 'LIGHT' })?.catch?.(() => {});
  } catch {
    /* no bridge */
  }
  return dark;
}

/**
 * Inline <head> script: the same as readStoredAppearance + applyAppearance,
 * in plain ES5, before the first paint — no flash of the default theme.
 * Built from the same constants so the two cannot drift.
 */
export function appearanceBootScript() {
  const lists = {
    bg: APPEARANCE_BACKGROUNDS,
    accent: APPEARANCE_ACCENTS,
    glass: APPEARANCE_GLASS,
    motion: APPEARANCE_MOTION,
    mode: APPEARANCE_MODES,
  };
  const theme = Object.fromEntries(
    Object.entries(BACKGROUND_META).map(([k, v]) => [k, [v.themeColor.light, v.themeColor.dark]]),
  );
  return `(function(){try{
var L=${JSON.stringify(lists)},D=${JSON.stringify(DEFAULT_APPEARANCE)},T=${JSON.stringify(theme)};
var s=null,a={},r=document.documentElement;
try{s=localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_KEY)});if(s)a=JSON.parse(s)||{};else{var o=localStorage.getItem(${JSON.stringify(LEGACY_DARK_KEY)});if(o!==null)a={mode:o==='true'?'dark':'light'};}}catch(e){}
var v={};for(var k in L){v[k]=L[k].indexOf(a[k])>=0?a[k]:D[k];}
var dk=v.bg==='black'||v.mode==='dark'||(v.mode==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
if(dk)r.classList.add('dark');else r.classList.remove('dark');
r.setAttribute('data-bg',v.bg);r.setAttribute('data-accent',v.accent);r.setAttribute('data-glass',v.glass);r.setAttribute('data-motion',v.motion);
r.style.colorScheme=dk?'dark':'light';
var c=T[v.bg][dk?1:0];
var n=document.querySelector('meta[name="theme-color"]');if(!n){n=document.createElement('meta');n.setAttribute('name','theme-color');document.head.appendChild(n);}n.setAttribute('content',c);
}catch(e){}})();`;
}
