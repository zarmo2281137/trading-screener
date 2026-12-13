'use client';
import * as React from 'react';
import * as P from '@radix-ui/react-popover';
import { cn } from '@/lib/cn';

export const PopoverRoot = P.Root;
export const PopoverTrigger = P.Trigger;
export function PopoverContent({ className, align = 'start', sideOffset = 8, ...p }: React.ComponentPropsWithoutRef<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={sideOffset} collisionPadding={8}
        className={cn('glass z-50 max-w-[calc(100vw-16px)] rounded-xl p-3 text-[12px] shadow-2xl shadow-black/60 outline-none data-[state=open]:animate-pop-in', className)} {...p} />
    </P.Portal>
  );
}
