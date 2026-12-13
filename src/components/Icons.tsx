import React from 'react';
import {
  BookOpen, CalendarDays, CandlestickChart, ChevronLeft, ChevronRight, Clock, FlaskConical, Layers, ListOrdered, Play, ShieldCheck, Sparkles, Trophy, Upload,
} from 'lucide-react';

/** Іконки інтерфейсу — lucide-react (назви збережено для сумісності) */
type P = { className?: string };
const sz = (c?: string) => `size-4 ${c ?? ''}`;
export const IconChart = ({ className }: P) => <CandlestickChart className={sz(className)} aria-hidden />;
export const IconFlask = ({ className }: P) => <FlaskConical className={sz(className)} aria-hidden />;
export const IconRank = ({ className }: P) => <Trophy className={sz(className)} aria-hidden />;
export const IconList = ({ className }: P) => <ListOrdered className={sz(className)} aria-hidden />;
export const IconCal = ({ className }: P) => <CalendarDays className={sz(className)} aria-hidden />;
export const IconShield = ({ className }: P) => <ShieldCheck className={sz(className)} aria-hidden />;
export const IconPlay = ({ className }: P) => <Play className={sz(className)} fill="currentColor" aria-hidden />;
export const IconUpload = ({ className }: P) => <Upload className={sz(className)} aria-hidden />;
export const IconChevron = ({ className, left }: P & { left?: boolean }) => (left ? <ChevronLeft className={sz(className)} aria-hidden /> : <ChevronRight className={sz(className)} aria-hidden />);
export const IconLayers = ({ className }: P) => <Layers className={sz(className)} aria-hidden />;
export const IconSun = ({ className }: P) => <Sparkles className={sz(className)} aria-hidden />;
export const IconClock = ({ className }: P) => <Clock className={sz(className)} aria-hidden />;
export const IconBook = ({ className }: P) => <BookOpen className={sz(className)} aria-hidden />;
