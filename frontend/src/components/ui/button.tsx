import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Button({ className, type = 'button', ...props }: ComponentProps<'button'>) {
  return (
    <button
      data-slot="button"
      type={type}
      className={cn(
        'inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}
