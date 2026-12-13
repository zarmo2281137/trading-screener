'use client';
import * as React from 'react';
import * as S from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Select на Radix UI (shadcn/ui) для коротких списків значень */
export function Select<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { v: T; l: string }[]; label?: string; className?: string }) {
  return (
    <S.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <S.Trigger aria-label={label} className={cn('inline-flex h-9 items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[13px] text-ink outline-none transition-colors hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-violet-400/60', className)}>
        <S.Value />
        <S.Icon><ChevronDown className="size-4 text-mute" /></S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={6} className="glass z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl p-1 shadow-2xl shadow-black/60 data-[state=open]:animate-pop-in">
          <S.Viewport>
            {options.map((o) => (
              <S.Item key={o.v} value={o.v} className="relative flex cursor-pointer select-none items-center rounded-lg py-1.5 pl-7 pr-3 text-[13px] text-ink outline-none data-[highlighted]:bg-white/[0.08]">
                <S.ItemIndicator className="absolute left-2"><Check className="size-3.5 text-violet-300" /></S.ItemIndicator>
                <S.ItemText>{o.l}</S.ItemText>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
