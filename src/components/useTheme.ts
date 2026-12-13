'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { ThemeName, applyTheme, currentTheme, initTheme, subscribeTheme } from '@/lib/theme';

let booted = false;
/** Поточна тема + перемикач. Перший виклик читає збережений вибір. */
export function useTheme(): [ThemeName, (t: ThemeName) => void] {
  const t = useSyncExternalStore(subscribeTheme, currentTheme, () => 'light' as ThemeName);
  useEffect(() => { if (!booted) { booted = true; initTheme(); } }, []);
  return [t, applyTheme];
}
