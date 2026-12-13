/**
 * Дизайн-система «Бюлетень»: друкований біржовий бюлетень / термінал.
 * Папір і чорнило, один сигнальний колір (помаранчевий), друкарський синій для другорядного,
 * банківські зелений і цегляно-червоний для прибутку/збитку. Дві теми: світла («папір») і темна («вугілля»).
 * Контраст кожного текстового кольору з фоном і панелями — WCAG AA (≥ 4.5:1), перевірено скриптом (див. PR 7).
 *
 * CSS-змінні (globals.css) задають кольори для Tailwind; цей об'єкт — для canvas (графік, крива equity, оверлеї),
 * які не читають CSS. `C` мутабельний: applyTheme() оновлює його, а графіки перемальовуються за ключем теми.
 */
export type ThemeName = 'light' | 'dark';

export interface Palette {
  bg: string; panel: string; panel2: string; line: string; ink: string; mute: string;
  lime: string; magenta: string; bull: string; bear: string; warn: string; low: string; grid: string;
}

export const PALETTES: Record<ThemeName, Palette> = {
  light: {
    bg: '#EFEBE2', panel: '#F8F6F0', panel2: '#E7E2D6', line: '#D3CBBA', ink: '#1A1814', mute: '#625C51',
    lime: '#AD3A0A', magenta: '#1E4FB8', bull: '#17704A', bear: '#B3261E', warn: '#8F5208', low: '#7A6400', grid: '#E4DED1',
  },
  dark: {
    bg: '#111110', panel: '#181816', panel2: '#22211E', line: '#34322D', ink: '#EDE9E0', mute: '#B3AD9F',
    lime: '#F68A47', magenta: '#8FB2FF', bull: '#5BCB95', bear: '#F47E72', warn: '#E6A23C', low: '#D9C25E', grid: '#1F1E1B',
  },
};

/** Поточна палітра для canvas-малювання */
export const C: Palette = { ...PALETTES.light };

const KEY = 'fx-smc-lab:theme';
const listeners = new Set<() => void>();
let current: ThemeName = 'light';

export function currentTheme(): ThemeName { return current; }

export function applyTheme(t: ThemeName): void {
  current = t;
  Object.assign(C, PALETTES[t]);
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', t === 'dark');
    document.documentElement.style.colorScheme = t;
  }
  try { localStorage.setItem(KEY, t); } catch { /* приватний режим */ }
  listeners.forEach((l) => l());
}

export function initTheme(): ThemeName {
  let t: ThemeName = 'light';
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'light' || s === 'dark') t = s;
    else if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) t = 'dark';
  } catch { /* ignore */ }
  applyTheme(t);
  return t;
}

export function subscribeTheme(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** rgba() з hex і прозорості — для заливок на canvas */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Скрипт для <head>: ставить клас теми до першого малювання (без «спалаху» світлої теми) */
export const THEME_BOOT = `try{var t=localStorage.getItem('${KEY}');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}if(t==='dark')document.documentElement.classList.add('dark');document.documentElement.style.colorScheme=t}catch(e){}`;
