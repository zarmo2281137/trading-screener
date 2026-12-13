import type { Metadata } from 'next';
// IBM Plex Sans / Mono (інтерфейс і числа) та Source Serif 4 (заголовки) — усі з кирилицею
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/source-serif-4/600.css';
import '@fontsource/source-serif-4/700.css';
import { THEME_BOOT } from '@/lib/theme';
import './globals.css';

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#EFEBE2' };

export const metadata: Metadata = {
  title: 'FX SMC Lab — SMC/ICT дослідження та бектест',
  description: 'Лабораторія аналізу FX / металів / індексів за SMC/ICT на реальних даних Yahoo Finance або вашому CSV',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uk" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body>{children}</body>
    </html>
  );
}
