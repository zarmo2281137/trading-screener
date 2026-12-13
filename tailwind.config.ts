import type { Config } from 'tailwindcss';

/**
 * Дизайн-система «Graphite»: нейтральна темна палітра (zinc), індиго-акцент, Inter + JetBrains Mono,
 * м'які радіуси й тіні в дусі shadcn/ui. Назви токенів (lime, magenta…) збережені для сумісності:
 * lime = основний акцент, magenta = другорядний (sky).
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#09090B',
        panel: '#111113',
        panel2: '#18181B',
        line: '#27272A',
        edge: 'rgba(255,255,255,0.07)',
        ink: '#F4F4F5',
        mute: '#A1A1AA',
        lime: '#818CF8',
        magenta: '#38BDF8',
        bull: '#34D399',
        bear: '#F87171',
        warn: '#FBBF24',
        low: '#FDE68A',
      },
      fontFamily: {
        sans: ['var(--font-ui)'],
        mono: ['var(--font-mono)'],
      },
      borderRadius: { DEFAULT: '6px', sm: '6px', md: '8px', lg: '10px', xl: '14px' },
      boxShadow: {
        neon: '0 0 0 1px rgba(129,140,248,.55), 0 0 0 4px rgba(129,140,248,.12)',
        'neon-mg': '0 0 0 1px rgba(56,189,248,.55), 0 0 0 4px rgba(56,189,248,.12)',
        card: '0 1px 2px rgba(0,0,0,.4), 0 8px 24px -12px rgba(0,0,0,.6)',
      },
    },
  },
  plugins: [],
};
export default config;
