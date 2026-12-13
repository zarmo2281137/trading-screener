'use client';
import React, { useEffect, useState } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';
import { useTheme } from './useTheme';

/** Шапка-«титул» бюлетеня: назва, дата випуску, перемикач теми */
export default function Masthead({ onMenu }: { onMenu: () => void }) {
  const [theme, setTheme] = useTheme();
  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' }).format(new Date()));
  }, []);
  return (
    <header className="flex shrink-0 items-center gap-4 border-b-[3px] border-double border-ink bg-panel px-3 py-2 sm:px-4">
      <button className="btn !h-8 !w-8 !p-0 md:hidden" onClick={onMenu} aria-label="Меню"><Menu className="size-4" /></button>
      <div className="flex min-w-0 items-baseline gap-3">
        <span className="serif whitespace-nowrap text-[24px] font-bold leading-none tracking-tight">FX SMC Lab</span>
        <span className="lbl hidden truncate lg:inline">Бюлетень ринку · SMC · тренд · пробій · price action</span>
      </div>
      <div className="ml-auto flex items-center gap-3">
        <span className="num hidden text-[11px] capitalize text-mute sm:inline">{today}</span>
        <div className="seg" role="group" aria-label="Тема">
          <button aria-pressed={theme === 'light'} onClick={() => setTheme('light')} className="inline-flex items-center" title="Світла тема"><Sun className="size-3.5" /><span className="ml-1.5 hidden sm:inline">Папір</span></button>
          <button aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')} className="inline-flex items-center" title="Темна тема"><Moon className="size-3.5" /><span className="ml-1.5 hidden sm:inline">Вугілля</span></button>
        </div>
      </div>
    </header>
  );
}
