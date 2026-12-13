'use client';
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

/** Кнопка shadcn/ui: варіанти default (градієнт), secondary, outline, ghost, destructive */
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-[13px] font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 hover:brightness-110',
        secondary: 'border border-white/10 bg-white/[0.06] text-ink hover:bg-white/[0.1]',
        outline: 'border border-white/10 bg-transparent text-ink hover:border-white/20 hover:bg-white/[0.05]',
        ghost: 'text-mute hover:bg-white/[0.06] hover:text-ink',
        destructive: 'border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20',
      },
      size: { default: 'h-9 px-4', sm: 'h-8 px-3 text-[12px]', lg: 'h-11 px-5 text-[14px]', icon: 'h-9 w-9' },
    },
    defaultVariants: { variant: 'secondary', size: 'default' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = 'Button';
