'use client';

import { Dialog as DialogPrimitive } from 'radix-ui';
import * as React from 'react';
import { CloseIcon } from '@/components/icons/close';
import { Button } from '@/components/ui/button';
import { usePortalContainer } from '@/components/ui/portal-container';
import { cn } from '@/lib/utils';

/** A window over the page that holds focus until it is closed. */
function Dialog(
  props: React.ComponentProps<typeof DialogPrimitive.Root>
): React.JSX.Element {
  return <DialogPrimitive.Root data-slot='dialog' {...props} />;
}

/** The button that opens the dialog. Focus comes back to it on close. */
function DialogTrigger(
  props: React.ComponentProps<typeof DialogPrimitive.Trigger>
): React.JSX.Element {
  return <DialogPrimitive.Trigger data-slot='dialog-trigger' {...props} />;
}

/** Puts the dialog at the end of the document. */
function DialogPortal(
  props: React.ComponentProps<typeof DialogPrimitive.Portal>
): React.JSX.Element {
  return <DialogPrimitive.Portal data-slot='dialog-portal' {...props} />;
}

/** Closes the dialog; usually `asChild` round a `Button`. */
function DialogClose(
  props: React.ComponentProps<typeof DialogPrimitive.Close>
): React.JSX.Element {
  return <DialogPrimitive.Close data-slot='dialog-close' {...props} />;
}

/** What lies between the dialog and the page: the sunk ground, partly
 *  seen through. No blur. */
function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>): React.JSX.Element {
  return (
    <DialogPrimitive.Overlay
      data-slot='dialog-overlay'
      className={cn('fixed inset-0 z-50 bg-scrim fade-motion', className)}
      {...props}
    />
  );
}

/*
 * The dialog itself: the float ground framed in ink at the line weight,
 * square cornered, centred with margins rather than a transform so the
 * motion of its arrival is only a fade.
 */
function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeLabel = 'Close',
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  /** Whether a close button sits in the dialog's top corner. */
  showCloseButton?: boolean;
  /** The close button's name, for a page in another language. */
  closeLabel?: string;
}): React.JSX.Element {
  // What had focus as the dialog opened, read just before focus moves in,
  // so focus goes back there on close even when the dialog was opened by a
  // key or by code rather than by its trigger.
  const returnTo = React.useRef<Element | null>(null);
  return (
    <DialogPortal container={usePortalContainer()}>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot='dialog-content'
        onOpenAutoFocus={event => {
          returnTo.current = document.activeElement;
          onOpenAutoFocus?.(event);
        }}
        onCloseAutoFocus={event => {
          onCloseAutoFocus?.(event);
          const back = returnTo.current;
          if (event.defaultPrevented) return;
          if (
            (back instanceof HTMLElement || back instanceof SVGElement) &&
            back.isConnected
          ) {
            event.preventDefault();
            back.focus();
          }
        }}
        className={cn(
          'fixed inset-0 z-50 m-auto grid h-fit w-[calc(100%-2rem)] max-w-md gap-4 rounded-soft edge-line border-ink bg-ground-float p-5 text-ui text-ink outline-none',
          'fade-motion',
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <DialogPrimitive.Close data-slot='dialog-close' asChild>
            <Button
              variant='ghost'
              size='icon-sm'
              className='absolute end-2.5 top-2.5'
              aria-label={closeLabel}
            >
              <CloseIcon size={16} />
            </Button>
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

/** The title and description, together. */
function DialogHeader({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot='dialog-header'
      className={cn('flex flex-col gap-1.5 pe-8', className)}
      {...props}
    />
  );
}

/** The dialog's actions, at its end, under a hairline. */
function DialogFooter({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot='dialog-footer'
      className={cn(
        '-mx-5 -mb-5 flex flex-col-reverse gap-2 border-t border-rule px-5 py-4 sm:flex-row sm:justify-end',
        className
      )}
      {...props}
    />
  );
}

/** The dialog's title, which names it for assistive technology. */
function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>): React.JSX.Element {
  return (
    <DialogPrimitive.Title
      data-slot='dialog-title'
      className={cn('text-body font-semibold leading-snug', className)}
      {...props}
    />
  );
}

/** A sentence that says what the dialog is for. */
function DialogDescription({
  className,
  ...props
}: React.ComponentProps<
  typeof DialogPrimitive.Description
>): React.JSX.Element {
  return (
    <DialogPrimitive.Description
      data-slot='dialog-description'
      className={cn('text-ui text-ink-soft', className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
