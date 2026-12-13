import type { Config } from 'tailwindcss';

/**
 * «Бюлетень»: кольори — CSS-змінні (світла / темна тема в globals.css, ті самі значення в src/lib/theme.ts).
 * Назви токенів збережені: lime = сигнальний акцент (помаранчевий), magenta = друкарський синій.
 * Радіуси прибрано — прямі кути, лінійки, без тіней.
 */
const v = (n: string) => `rgb(var(--c-${n}) / <alpha-value>)`;
const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'), panel: v('panel'), panel2: v('panel2'), line: v('line'), edge: v('line'),
        ink: v('ink'), mute: v('mute'), lime: v('lime'), magenta: v('magenta'),
        bull: v('bull'), bear: v('bear'), warn: v('warn'), low: v('low'),
      },
      fontFamily: { sans: ['var(--font-ui)'], mono: ['var(--font-mono)'], serif: ['var(--font-serif)'] },
      borderRadius: { DEFAULT: '0px', sm: '0px', md: '0px', lg: '0px', xl: '0px', '2xl': '0px', full: '9999px' },
      boxShadow: { neon: '0 0 0 1px rgb(var(--c-ink))', 'neon-mg': '0 0 0 1px rgb(var(--c-magenta))', card: 'none', glow: 'none' },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-in': { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(0)' } },
      },
      animation: { 'fade-in': 'fade-in .12s ease-out', 'pop-in': 'fade-in .12s ease-out', 'slide-in': 'slide-in .18s ease-out', shimmer: 'fade-in 1s ease-in-out infinite alternate' },
    },
  },
  plugins: [],
};
export default config;
