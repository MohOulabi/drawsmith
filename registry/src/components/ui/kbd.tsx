import type * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * A key, as Cascadia Mono in a hairline frame. Keys are always set left to
 * right and kept apart from the text around them, so a chord reads the
 * same in an Arabic sentence.
 */
function Kbd({
  className,
  ...props
}: React.ComponentProps<'kbd'>): React.JSX.Element {
  return (
    <kbd
      data-slot='kbd'
      dir='ltr'
      className={cn(
        'inline-flex h-[18px] w-fit min-w-[18px] items-center justify-center gap-0.5 rounded-soft border border-rule px-[5px]',
        'font-mono text-key leading-none font-normal text-ink-soft [unicode-bidi:isolate] select-none',
        className
      )}
      {...props}
    />
  );
}

/** Keys pressed together or one after another, side by side. */
function KbdGroup({
  className,
  ...props
}: React.ComponentProps<'span'>): React.JSX.Element {
  return (
    <span
      data-slot='kbd-group'
      dir='ltr'
      className={cn('inline-flex items-center gap-1', className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
