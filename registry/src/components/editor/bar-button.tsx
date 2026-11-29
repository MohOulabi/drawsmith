'use client';

import type { Shortcut } from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { Kbd } from '@/components/ui/kbd';
import { ToolbarButton } from '@/components/ui/toolbar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/** Where a bar's tooltips open: under a bar along the top, beside a rail
 *  on the side it sits. */
export type TooltipPlace = 'below' | 'beside' | 'above';

/** What `BarButton` takes. */
export interface BarButtonProps
  extends Omit<React.ComponentProps<typeof ToolbarButton>, 'children'> {
  /** The name, read out and shown in the tooltip. */
  label: string;
  /** The picture. With no `children` the button shows only it. */
  icon?: React.ReactNode;
  /** Words beside the icon, for a button that is not icon-only. */
  children?: React.ReactNode;
  /** The keys that do the same, shown in the tooltip and given as
   *  `aria-keyshortcuts`. */
  shortcut?: Pick<Shortcut, 'label' | 'aria'> | undefined;
  /** Whether it would do anything now. A button that would not stays
   *  focusable, so it can be found and its tooltip read, and does
   *  nothing. */
  enabled?: boolean;
  /** Why it would do nothing, in one line: shown under its name in the
   *  tooltip and given as its description while it is turned off. */
  why?: string | null | undefined;
  /** For a tool or a toggle: whether it is on. */
  pressed?: boolean;
  /** Where its tooltip opens. Default `below`. */
  tooltip?: TooltipPlace;
}

/** The tooltip's side for a place, in the page's direction: beside a rail
 *  on the inline-start side opens towards the inline end. */
function sideOf(place: TooltipPlace, dir: 'ltr' | 'rtl') {
  if (place === 'below') return 'bottom';
  if (place === 'above') return 'top';
  return dir === 'rtl' ? 'left' : 'right';
}

/**
 * A button in one of the editor's bars: a ghost until hovered, with its
 * name and keys in a tooltip. A tool or toggle that is on is framed in ink
 * at the line weight, so it reads by its frame and never by a colour at
 * rest; a button that would do nothing is drawn faint and does nothing.
 * It is `data-slot="bar-button"`; a tool or toggle has `data-state` `on`
 * or `off`, a button that opens a popover or menu has the `open` or
 * `closed` its trigger gives it, and one that would do nothing has
 * `data-disabled`.
 */
export function BarButton({
  label,
  icon,
  children,
  shortcut,
  enabled = true,
  why,
  pressed,
  tooltip = 'below',
  className,
  onClick,
  ...props
}: BarButtonProps): React.JSX.Element {
  const dir = Direction.useDirection();
  const iconOnly = children === undefined;
  const whyId = React.useId();
  const said = !enabled && why ? why : null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <ToolbarButton
          size={iconOnly ? 'icon' : 'sm'}
          aria-label={iconOnly ? label : undefined}
          aria-disabled={enabled ? undefined : true}
          aria-pressed={pressed}
          aria-keyshortcuts={shortcut?.aria}
          aria-describedby={said ? whyId : undefined}
          className={cn(
            // An icon button is the icon and 7 px either side, as the bars
            // are drawn; one with words grows to fit them.
            iconOnly && 'w-[34px]',
            'aria-pressed:edge-line aria-pressed:border-ink aria-pressed:bg-ground-raised aria-pressed:text-ink aria-pressed:hover:text-hand-ink',
            'aria-disabled:cursor-not-allowed aria-disabled:border-transparent aria-disabled:bg-transparent aria-disabled:text-rule-strong',
            'aria-disabled:hover:border-transparent aria-disabled:hover:bg-transparent aria-disabled:hover:text-rule-strong aria-disabled:active:bg-transparent',
            className
          )}
          onClick={event => {
            if (enabled) onClick?.(event);
          }}
          {...props}
          data-slot='bar-button'
          {...(pressed === undefined
            ? {}
            : { 'data-state': pressed ? 'on' : 'off' })}
          data-disabled={enabled ? undefined : ''}
        >
          {icon}
          {children}
        </ToolbarButton>
      </TooltipTrigger>
      <TooltipContent
        side={sideOf(tooltip, dir)}
        className={said ? 'flex-wrap gap-y-0.5 whitespace-normal' : undefined}
      >
        {label}
        {shortcut ? <Kbd>{shortcut.label}</Kbd> : null}
        {said ? (
          <span data-slot='bar-button-why' className='basis-full text-ink-soft'>
            {said}
          </span>
        ) : null}
      </TooltipContent>
      {said ? (
        <span id={whyId} hidden>
          {said}
        </span>
      ) : null}
    </Tooltip>
  );
}
