'use client';
import * as React from 'react';
import * as S from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Select на Radix UI (shadcn/ui) для коротких списків значень */
export function Select<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { v: T; l: string }[]; label?: string; className?: string }) {
  return (
    <S.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <S.Trigger aria-label={label} className={cn('inline-flex h-8 items-center justify-between gap-2 border border-ink/25 bg-panel px-2.5 text-[12px] text-ink outline-none transition-colors hover:border-ink', className)}>
        <S.Value />
        <S.Icon><ChevronDown className="size-4 text-mute" /></S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={6} className="z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden border border-ink bg-panel data-[state=open]:animate-fade-in">
          <S.Viewport>
            {options.map((o) => (
              <S.Item key={o.v} value={o.v} className="relative flex cursor-pointer select-none items-center py-1.5 pl-7 pr-3 text-[12px] text-ink outline-none data-[highlighted]:bg-ink data-[highlighted]:text-panel">
                <S.ItemIndicator className="absolute left-2"><Check className="size-3.5" /></S.ItemIndicator>
                <S.ItemText>{o.l}</S.ItemText>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
