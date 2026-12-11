'use client';

import type { Color, RunStyle } from '@drawsmith/core';
import {
  type TextField as OpenField,
  useAbilities,
  useAnchor,
  useEditorSession,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { BarButton } from '@/components/editor/bar-button';
import {
  type ColorPickerProps,
  ColourChoices,
} from '@/components/editor/colour-field';
import { TextField } from '@/components/editor/fields';
import { usableLink } from '@/components/editor/inspector-group';
import { useEditorLabels } from '@/components/editor/labels';
import { LinkIcon } from '@/components/icons/link';
import { PigmentIcon } from '@/components/icons/pigment';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { usePortalContainer } from '@/components/ui/portal-container';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';

/** Screen pixels between the open field's element and the bar. */
const GAP = 12;

/** The looks a button turns on and off, with the glyph it shows. */
const LOOKS = [
  {
    key: 'fontWeight',
    on: 700,
    word: 'bold',
    glyph: 'B',
    className: 'font-bold',
  },
  { key: 'italic', on: true, word: 'italic', glyph: 'I', className: 'italic' },
  {
    key: 'underline',
    on: true,
    word: 'underline',
    glyph: 'U',
    className: 'underline',
  },
  {
    key: 'strikethrough',
    on: true,
    word: 'strikethrough',
    glyph: 'S',
    className: 'line-through',
  },
] as const;

/** What `TextBar` takes. */
export interface TextBarProps {
  /** A host's own colour picker in the colour popover. */
  colorPicker?: React.ComponentType<ColorPickerProps>;
  className?: string;
}

/** The text field open on the canvas, as the session's overlay has it:
 *  none for a cell of a row, which is plain text and has no looks. */
function useOpenField(): OpenField | null {
  const session = useEditorSession();
  const subscribe = React.useCallback(
    (fn: () => void) => session?.subscribe(fn) ?? (() => {}),
    [session]
  );
  return React.useSyncExternalStore(
    subscribe,
    () => {
      const field = session?.getOverlay().field ?? null;
      return field?.part === 'cell' ? null : field;
    },
    () => null
  );
}

/** The field's own element on the page, to give focus back to. */
function fieldElement(bar: HTMLElement | null): HTMLElement | null {
  return (
    bar?.ownerDocument.querySelector<HTMLElement>(
      '.drawsmith-text-layer .drawsmith-text-field'
    ) ?? null
  );
}

/**
 * A small bar of looks that floats above the text field while it is open,
 * for the words selected in it: bold, italic, underline, a line through,
 * the colour of the words from the palette, and a link. It follows the
 * patterns of `SelectionBar`: placed through `useAnchor` by the element
 * whose text is edited, drawn into the shell's portal, arrow keys along it
 * and Escape back to the field. A press on it leaves focus and the
 * selection in the field, and the bar and its popovers carry
 * `data-drawsmith-keeps-field`, so moving into them leaves the field open.
 * Each button sends the field a `style` or `unstyle` event, which the
 * session applies over the selection; it is off while nothing is selected.
 */
export function TextBar({
  colorPicker,
  className,
}: TextBarProps): React.JSX.Element | null {
  const words = useEditorLabels();
  const session = useEditorSession();
  const { readOnly } = useAbilities();
  const container = usePortalContainer();
  const dir = Direction.useDirection();
  const field = useOpenField();
  const anchor = useAnchor({
    by: field && !readOnly ? { id: field.id } : null,
    side: 'top',
    gap: GAP,
  });
  const element = React.useRef<HTMLDivElement | null>(null);
  const ref = React.useCallback(
    (el: HTMLDivElement | null) => {
      element.current = el;
      anchor.ref(el);
    },
    [anchor.ref]
  );
  const back = React.useCallback(() => {
    fieldElement(element.current)?.focus({ preventScroll: true });
  }, []);
  const send = (
    event:
      | { type: 'style'; style: RunStyle }
      | {
          type: 'unstyle';
          keys: (keyof RunStyle)[];
        }
  ): void => {
    session?.field(event);
  };
  const shown = anchor.side !== null && field !== null;
  const some = field !== null && field.selection.from !== field.selection.to;
  const over = field?.over.style ?? {};
  const bar = (
    <div
      ref={ref}
      data-slot='text-bar-anchor'
      className='pointer-events-none z-30'
    >
      {shown ? (
        <Toolbar
          data-slot='text-bar'
          data-drawsmith-keeps-field=''
          aria-label={words.textBar}
          dir={dir}
          loop
          className={cn(
            'pointer-events-auto min-h-0 gap-0.5 rounded-soft border border-rule-strong bg-ground-raised p-0.5',
            '[animation:lw-fade-in_var(--lw-duration-in)_var(--lw-ease)] motion-reduce:animate-none',
            className
          )}
          // A press keeps focus, and so the selection, in the field.
          onMouseDown={e => e.preventDefault()}
          onKeyDown={e => {
            if (
              !(e.target instanceof Node) ||
              !e.currentTarget.contains(e.target)
            )
              return;
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              back();
            }
          }}
        >
          {LOOKS.map(look => {
            const on = over[look.key] === look.on;
            return (
              <BarButton
                key={look.key}
                data-look={look.key}
                label={words[look.word]}
                tooltip='above'
                pressed={on}
                enabled={some}
                onClick={() =>
                  on
                    ? send({ type: 'unstyle', keys: [look.key] })
                    : send({ type: 'style', style: { [look.key]: look.on } })
                }
                icon={
                  <span aria-hidden className={cn('text-ui', look.className)}>
                    {look.glyph}
                  </span>
                }
              />
            );
          })}
          <ToolbarSeparator className='mx-0.5' />
          <ColourButton
            field={field}
            enabled={some}
            colorPicker={colorPicker}
            back={back}
            send={send}
          />
          <LinkButton field={field} enabled={some} back={back} send={send} />
        </Toolbar>
      ) : null}
    </div>
  );
  return container ? createPortal(bar, container) : bar;
}

type Send = (
  event:
    | { type: 'style'; style: RunStyle }
    | { type: 'unstyle'; keys: (keyof RunStyle)[] }
) => void;

/** The colour of the selected words, from the palette or the host's
 *  picker; none gives them the label's own colour back. */
function ColourButton({
  field,
  enabled,
  colorPicker,
  back,
  send,
}: {
  field: OpenField | null;
  enabled: boolean;
  colorPicker?: React.ComponentType<ColorPickerProps> | undefined;
  back: () => void;
  send: Send;
}): React.JSX.Element {
  const words = useEditorLabels();
  const value = (field?.over.style.textColor ?? null) as Color | null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <BarButton
          data-look='textColor'
          label={words.textColour}
          tooltip='above'
          enabled={enabled}
          icon={
            <span className='relative grid place-items-center'>
              <PigmentIcon />
              <span
                aria-hidden='true'
                className='absolute inset-x-0.5 -bottom-1 h-[3px] rounded-soft border border-rule'
                style={{
                  background:
                    value === null
                      ? 'transparent'
                      : value.startsWith('#')
                        ? value
                        : `var(--drawsmith-${value})`,
                }}
              />
            </span>
          }
        />
      </PopoverTrigger>
      <PopoverContent
        side='bottom'
        align='center'
        sideOffset={10}
        aria-label={words.textColour}
        data-drawsmith-keeps-field=''
        className='w-[264px] gap-3 p-3'
        onCloseAutoFocus={e => {
          e.preventDefault();
          back();
        }}
      >
        <ColourChoices
          label={words.textColour}
          value={value}
          onChange={colour =>
            colour === null
              ? send({ type: 'unstyle', keys: ['textColor'] })
              : send({ type: 'style', style: { textColor: colour } })
          }
          colorPicker={colorPicker}
        />
      </PopoverContent>
    </Popover>
  );
}

/** The link of the selected words: an address checked as the document's
 *  reader checks it, set on Enter, and a button that takes it off. */
function LinkButton({
  field,
  enabled,
  back,
  send,
}: {
  field: OpenField | null;
  enabled: boolean;
  back: () => void;
  send: Send;
}): React.JSX.Element {
  const words = useEditorLabels();
  const [open, setOpen] = React.useState(false);
  const link = field?.over.style.link ?? '';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <BarButton
          data-look='link'
          label={words.link}
          tooltip='above'
          pressed={link !== ''}
          enabled={enabled}
          icon={<LinkIcon />}
        />
      </PopoverTrigger>
      <PopoverContent
        side='bottom'
        align='center'
        sideOffset={10}
        aria-label={words.link}
        data-drawsmith-keeps-field=''
        className='w-[280px] gap-2 p-3'
        onCloseAutoFocus={e => {
          e.preventDefault();
          back();
        }}
      >
        <TextField
          data-field='run-link'
          label={words.link}
          value={link}
          dir='ltr'
          placeholder='https://'
          problem={text =>
            text.trim() === '' || usableLink(text)
              ? undefined
              : words.linkUnusable
          }
          onCommit={text => {
            const address = text.trim();
            if (address === '') send({ type: 'unstyle', keys: ['link'] });
            else send({ type: 'style', style: { link: address } });
            setOpen(false);
          }}
        />
        {link !== '' ? (
          <Button
            variant='plain'
            size='sm'
            data-action='remove-link'
            onClick={() => {
              send({ type: 'unstyle', keys: ['link'] });
              setOpen(false);
            }}
          >
            {words.removeLink}
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
