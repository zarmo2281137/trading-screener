'use client';
import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Dialog / Sheet на Radix UI у стилі shadcn/ui */
export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

const Overlay = React.forwardRef<React.ElementRef<typeof D.Overlay>, React.ComponentPropsWithoutRef<typeof D.Overlay>>(({ className, ...p }, ref) => (
  <D.Overlay ref={ref} className={cn('fixed inset-0 z-50 bg-black/70 backdrop-blur-sm data-[state=open]:animate-fade-in', className)} {...p} />
));
Overlay.displayName = 'DialogOverlay';

export function DialogContent({ className, children, heading: title, description, ...p }: Omit<React.ComponentPropsWithoutRef<typeof D.Content>, 'title'> & { heading: React.ReactNode; description?: React.ReactNode }) {
  return (
    <D.Portal>
      <Overlay />
      <D.Content
        className={cn('glass fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[min(92vw,860px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-2xl p-5 shadow-2xl shadow-black/60 data-[state=open]:animate-pop-in', className)}
        {...p}
      >
        <div className="flex items-start gap-3 pr-8">
          <div>
            <D.Title className="text-[17px] font-semibold tracking-tight">{title}</D.Title>
            {description ? <D.Description className="mt-1 text-[13px] leading-relaxed text-mute">{description}</D.Description> : <D.Description className="sr-only">Діалог</D.Description>}
          </div>
        </div>
        {children}
        <D.Close className="absolute right-4 top-4 rounded-lg p-1.5 text-mute transition-colors hover:bg-white/10 hover:text-ink" aria-label="Закрити"><X className="size-4" /></D.Close>
      </D.Content>
    </D.Portal>
  );
}

/** Висувна панель (мобільне меню) */
export function SheetContent({ className, children, title, ...p }: React.ComponentPropsWithoutRef<typeof D.Content> & { title: string }) {
  return (
    <D.Portal>
      <Overlay />
      <D.Content className={cn('fixed inset-y-0 left-0 z-50 flex w-[290px] max-w-[85vw] flex-col bg-[#0B0E1A] shadow-2xl shadow-black data-[state=open]:animate-slide-in', className)} {...p}>
        <D.Title className="sr-only">{title}</D.Title>
        <D.Description className="sr-only">{title}</D.Description>
        {children}
      </D.Content>
    </D.Portal>
  );
}
