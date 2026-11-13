import { cva } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * Buttons are ink at rest; the hand's vermilion arrives on hover, because
 * hovering is the hand at work, and a press darkens it. `primary` is the one
 * filled in ink, `plain` is framed, `ghost` has no frame until it is
 * hovered (the toolbar's buttons). A pressed toggle (`aria-pressed`) keeps a
 * frame at rest.
 */
/** The looks a button comes in. */
export interface ButtonVariantProps {
  variant?: 'primary' | 'plain' | 'ghost' | null;
  size?: 'default' | 'sm' | 'icon' | 'icon-sm' | null;
}

const buttonVariants: (props?: ButtonVariantProps) => string = cva(
  [
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-soft border',
    'font-sans text-ui leading-none select-none',
    'transition-[color,background-color,border-color] duration-(--lw-duration-state) ease-calm',
    'outline-none focus-visible:focus-ring',
    'disabled:cursor-not-allowed aria-disabled:cursor-not-allowed',
    "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        primary: [
          'edge-line border-ink bg-ink font-semibold text-ground',
          'hover:border-hand hover:bg-hand hover:text-on-hand',
          'active:border-hand-ink active:bg-hand-ink active:text-on-hand',
          'disabled:border-rule disabled:bg-ground-sunk disabled:text-ink-soft',
        ],
        plain: [
          'edge-line border-rule-strong bg-transparent font-semibold text-ink',
          'hover:border-hand hover:text-hand-ink',
          'active:bg-hand-wash',
          'aria-pressed:border-ink aria-pressed:bg-ground-raised',
          'disabled:border-rule disabled:bg-transparent disabled:text-ink-soft',
        ],
        ghost: [
          'border-transparent bg-transparent font-medium text-ink',
          'hover:border-rule hover:bg-ground-raised hover:text-hand-ink',
          'active:bg-hand-wash',
          'aria-pressed:border-rule-strong aria-pressed:bg-ground-raised',
          'disabled:border-transparent disabled:bg-transparent disabled:text-rule-strong',
        ],
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3',
        icon: 'size-8 px-0 [&_svg:not([class*=size-])]:size-5',
        'icon-sm': 'size-7 px-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  }
);

/** A button in Lineweight's three looks. `asChild` lends the look to a
 *  link or another element. */
function Button({
  className,
  variant = 'primary',
  size = 'default',
  asChild = false,
  type,
  ...props
}: React.ComponentProps<'button'> &
  ButtonVariantProps & {
    asChild?: boolean;
  }): React.JSX.Element {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot='button'
      data-variant={variant}
      data-size={size}
      type={asChild ? type : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
