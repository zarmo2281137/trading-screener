'use client';
import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Dialog / Sheet на Radix UI: фокус-пастка, Escape, aria; вигляд — «Бюлетень» (папір, лінійка, без тіней) */
export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

const Overlay = React.forwardRef<React.ElementRef<typeof D.Overlay>, React.ComponentPropsWithoutRef<typeof D.Overlay>>(({ className, ...p }, ref) => (
  <D.Overlay ref={ref} className={cn('fixed inset-0 z-50 bg-ink/40 data-[state=open]:animate-fade-in', className)} {...p} />
));
Overlay.displayName = 'DialogOverlay';

export function DialogContent({ className, children, heading: title, description, ...p }: Omit<React.ComponentPropsWithoutRef<typeof D.Content>, 'title'> & { heading: React.ReactNode; description?: React.ReactNode }) {
  return (
    <D.Portal>
      <Overlay />
      <D.Content
        className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[min(92vw,860px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto border border-ink bg-panel p-5 data-[state=open]:animate-fade-in', className)}
        {...p}
      >
        <div className="border-b-[3px] border-double border-ink pb-2 pr-8">
          <D.Title className="serif text-[22px] font-bold leading-tight tracking-tight">{title}</D.Title>
          {description ? <D.Description className="mt-1 text-[13px] leading-relaxed text-mute">{description}</D.Description> : <D.Description className="sr-only">Діалог</D.Description>}
        </div>
        {children}
        <D.Close className="absolute right-4 top-4 p-1 text-mute hover:text-ink" aria-label="Закрити"><X className="size-4" /></D.Close>
      </D.Content>
    </D.Portal>
  );
}

/** Висувна панель (мобільний «зміст») */
export function SheetContent({ className, children, title, ...p }: React.ComponentPropsWithoutRef<typeof D.Content> & { title: string }) {
  return (
    <D.Portal>
      <Overlay />
      <D.Content className={cn('fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-ink bg-panel data-[state=open]:animate-slide-in', className)} {...p}>
        <div className="serif border-b-[3px] border-double border-ink px-3 py-2 text-[20px] font-bold">{title}</div>
        <D.Description className="sr-only">{title}</D.Description>
        <D.Title className="sr-only">{title}</D.Title>
        {children}
      </D.Content>
    </D.Portal>
  );
}
