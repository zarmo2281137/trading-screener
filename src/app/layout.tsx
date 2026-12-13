import type { Metadata } from 'next';
// Inter (variable) містить кирилицю — один шрифт для латиниці й українського тексту
import '@fontsource-variable/inter/index.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './globals.css';

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#070A13' };

export const metadata: Metadata = {
  title: 'FX SMC Lab — SMC/ICT дослідження та бектест',
  description: 'Лабораторія аналізу FX / металів / індексів за SMC/ICT на реальних даних Yahoo Finance або вашому CSV',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uk">
      <body>{children}</body>
    </html>
  );
}
