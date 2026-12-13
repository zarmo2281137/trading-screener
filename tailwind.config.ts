import type { Config } from 'tailwindcss';

/**
 * Дизайн-система «Aurora»: темно-синій фон з градієнтною «авророю», скляні картки (glass),
 * фіолетово-бузковий акцент з градієнтом indigo → violet → fuchsia, бірюзовий другорядний акцент.
 * Компоненти — Radix UI у стилі shadcn/ui (src/components/ui), іконки — lucide-react, анімації — framer-motion.
 * Назви токенів (lime, magenta…) збережені для сумісності: lime = основний акцент, magenta = другорядний.
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#070A13',
        panel: '#0E1222',
        panel2: '#151A2E',
        line: '#232842',
        edge: 'rgba(255,255,255,0.08)',
        ink: '#EEF0FF',
        mute: '#8E93B5',
        lime: '#A78BFA',
        magenta: '#22D3EE',
        bull: '#34D399',
        bear: '#FB7185',
        warn: '#FBBF24',
        low: '#FDE68A',
      },
      fontFamily: { sans: ['var(--font-ui)'], mono: ['var(--font-mono)'] },
      borderRadius: { DEFAULT: '8px', sm: '8px', md: '10px', lg: '14px', xl: '16px', '2xl': '20px' },
      boxShadow: {
        neon: '0 0 0 1px rgba(167,139,250,.6), 0 0 0 4px rgba(167,139,250,.15)',
        'neon-mg': '0 0 0 1px rgba(34,211,238,.6), 0 0 0 4px rgba(34,211,238,.15)',
        card: '0 1px 0 rgba(255,255,255,.04) inset, 0 10px 30px -12px rgba(0,0,0,.7)',
        glow: '0 0 40px -8px rgba(139,92,246,.55)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': { from: { opacity: '0', transform: 'translate(var(--tw-translate-x), var(--tw-translate-y)) scale(.97)' }, to: { opacity: '1', transform: 'translate(var(--tw-translate-x), var(--tw-translate-y)) scale(1)' } },
        'slide-in': { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(0)' } },
        shimmer: { from: { backgroundPosition: '200% 0' }, to: { backgroundPosition: '-200% 0' } },
      },
      animation: {
        'fade-in': 'fade-in .18s ease-out',
        'pop-in': 'pop-in .18s ease-out',
        'slide-in': 'slide-in .22s cubic-bezier(.2,.8,.2,1)',
        shimmer: 'shimmer 1.6s linear infinite',
      },
    },
  },
  plugins: [],
};
export default config;
