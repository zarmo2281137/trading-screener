import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0A0D12',
        panel: '#111620',
        panel2: '#161C28',
        line: '#1E2634',
        ink: '#E5E7EB',
        mute: '#8B95A7',
        bull: '#10B981',
        bear: '#EF4444',
        warn: '#F59E0B',
        low: '#EAB308',
        poi: '#3B82F6',
        liq: '#8B5CF6',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
export default config;
