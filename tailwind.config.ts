import type { Config } from 'tailwindcss';

/** Дизайн-система «Графіт + неон». */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0B0B0F',
        panel: '#15151C',
        panel2: '#1C1C25',
        line: '#24242E',
        edge: 'rgba(198,255,61,0.12)',
        ink: '#ECECF1',
        mute: '#8A8A99',
        lime: '#C6FF3D',
        magenta: '#FF3DCB',
        bull: '#3DFFB4',
        bear: '#FF4D6D',
        warn: '#FFB547',
        low: '#E8E36A',
      },
      fontFamily: {
        sans: ['var(--font-ui)'],
        mono: ['var(--font-mono)'],
      },
      borderRadius: { DEFAULT: '2px', sm: '2px', md: '3px', lg: '4px' },
      boxShadow: {
        neon: '0 0 0 1px #C6FF3D, 0 0 18px rgba(198,255,61,.25)',
        'neon-mg': '0 0 0 1px #FF3DCB, 0 0 18px rgba(255,61,203,.25)',
      },
    },
  },
  plugins: [],
};
export default config;
