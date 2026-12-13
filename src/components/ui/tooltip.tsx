'use client';
import * as React from 'react';
import * as T from '@radix-ui/react-tooltip';

export const TooltipProvider = T.Provider;
/** Підказка Radix; якщо content порожній — повертає дочірній елемент як є */
export function Tip({ content, side = 'right', children }: { content?: React.ReactNode; side?: 'top' | 'right' | 'bottom' | 'left'; children: React.ReactElement }) {
  if (!content) return children;
  return (
    <T.Root delayDuration={200}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-[60] bg-ink px-2 py-1 text-[12px] text-panel">{content}</T.Content>
      </T.Portal>
    </T.Root>
  );
}
