'use client';

import type { Color, Side } from '@drawsmith/core';
import { lookup, type StylePatch } from '@drawsmith/core/edit';
import {
  ariaKeys,
  type CommandValue,
  formatKeys,
  MIXED,
  type Mixed,
  useAbilities,
  useAnchor,
  useCommand,
  useCommands,
  useEditorSession,
  useKeymap,
  usePointerType,
  useStyle,
  useUndoStep,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { ALIGN_CALLS } from '@/components/editor/arrange';
import { BarButton } from '@/components/editor/bar-button';
import {
  type ColorPickerProps,
  ColourChoices,
} from '@/components/editor/colour-field';
import { useRead } from '@/components/editor/fields';
import { FLOATING_ACTION, useFloatingPart } from '@/components/editor/floating';
import { useEditorLabels } from '@/components/editor/labels';
import { AlignLeftIcon } from '@/components/icons/align-left';
import { ConnectorIcon } from '@/components/icons/connector';
import { CopyIcon } from '@/components/icons/copy';
import { DeleteIcon } from '@/components/icons/delete';
import { FrameIcon } from '@/components/icons/frame';
import { MergeIcon } from '@/components/icons/merge';
import { MoreIcon } from '@/components/icons/more';
import { PigmentIcon } from '@/components/icons/pigment';
import { ReverseIcon } from '@/components/icons/reverse';
import { SeparateIcon } from '@/components/icons/separate';
import { StraightenIcon } from '@/components/icons/straighten';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { usePortalContainer } from '@/components/ui/portal-container';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';

/** What the bar is about: one node, one line, or anything else (several
 *  elements, or a group or frame). */
export type SelectionSubject = 'node' | 'edge' | 'many';

/** Screen pixels between the selection and the bar: past the connection
 *  points, which stand 20 px outside a node with a dot of 8 (12 under the
 *  pointer), so the bar never covers a handle. A finger's handles are
 *  drawn half as large again. */
const GAP = 32;
const TOUCH_GAP = 44;

/** What `SelectionBar` takes. */
export interface SelectionBarProps {
  /**
   * The bar's actions, as a function of what is selected and the bar's own
   * for it: return `defaults` beside buttons of the host's own to add to
   * them (`<>{defaults}<BarButton … /></>`), or only the host's to replace
   * them. A host's buttons are `BarButton`s with `tooltip='above'`, so
   * they take part in the bar's arrow keys.
   */
  actions?: (
    subject: SelectionSubject,
    defaults: React.ReactNode
  ) => React.ReactNode;
  /** A host's own colour picker in the colour popover. */
  colorPicker?: React.ComponentType<ColorPickerProps>;
  className?: string;
}

/** A button that runs a command, with the command's label and keys. */
function CommandButton({
  value,
  command,
  icon,
  label,
}: {
  value: CommandValue;
  command: string;
  icon: React.ReactNode;
  label?: string;
}): React.JSX.Element {
  return (
    <BarButton
      data-command={command}
      label={label ?? value.label}
      tooltip='above'
      icon={icon}
      shortcut={value.shortcut}
      enabled={value.enabled}
      onClick={() => value.run()}
    />
  );
}

/** The colour of the selection, as a button that opens the colour field's
 *  choices: the fill of nodes and frames, the line of edges. A drag in the
 *  picker is one undo step. */
function ColourButton({
  colorPicker,
}: {
  colorPicker?: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values, setStyle } = useStyle();
  const { readOnly } = useAbilities();
  const step = useUndoStep();
  const field: 'fill' | 'color' | null =
    'fill' in values ? 'fill' : 'color' in values ? 'color' : null;
  if (field === null) return null;
  const value = (values[field] ?? null) as Color | null | Mixed;
  const set = (colour: Color | null, continued = false) =>
    step(continued, options =>
      setStyle({ [field]: colour } as StylePatch, options)
    );
  const label = field === 'fill' ? words.fill : words.line;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <BarButton
          data-action='colour'
          label={label}
          tooltip='above'
          enabled={!readOnly}
          icon={
            <span className='relative grid place-items-center'>
              <PigmentIcon />
              <span
                aria-hidden='true'
                className='absolute inset-x-0.5 -bottom-1 h-[3px] rounded-soft border border-rule'
                style={{
                  background:
                    value === null || value === MIXED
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
        aria-label={label}
        data-colour-field={field}
        className='w-[264px] gap-3 p-3'
      >
        <ColourChoices
          label={label}
          value={value}
          onChange={set}
          colorPicker={colorPicker}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Align and space evenly, as a menu: the calls the inspector offers. */
function AlignButton(): React.JSX.Element {
  const words = useEditorLabels();
  const values = useCommands(ALIGN_CALLS);
  const any = values.some(v => v.enabled);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <BarButton
          data-action='align'
          label={words.align}
          tooltip='above'
          icon={<AlignLeftIcon />}
          enabled={any}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side='bottom'
        align='center'
        sideOffset={10}
        aria-label={words.align}
        className='min-w-52'
      >
        {ALIGN_CALLS.map((call, i) => {
          const value = values[i];
          if (!value) return null;
          return (
            <DropdownMenuItem
              key={call.id}
              data-command={call.id}
              disabled={!value.enabled}
              aria-keyshortcuts={value.shortcut?.aria}
              onSelect={() => value.run()}
            >
              {words[call.word]}
              {value.shortcut ? (
                <DropdownMenuShortcut>
                  {value.shortcut.label}
                </DropdownMenuShortcut>
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The side a new connected node goes: the way the diagram flows. */
function flowSide(direction: string | undefined): Side {
  if (direction === 'LR') return 'right';
  if (direction === 'RL') return 'left';
  if (direction === 'BT') return 'top';
  return 'bottom';
}

/** The bar's own actions for what is selected. */
function Actions({
  subject,
  colorPicker,
}: {
  subject: SelectionSubject;
  colorPicker?: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element {
  const words = useEditorLabels();
  const direction = useRead(s => s.doc.direction);
  const duplicate = useCommand('duplicate');
  const remove = useCommand('deleteElements');
  const connected = useCommand('addConnectedNode', {
    side: flowSide(direction),
  });
  const reverse = useCommand('reverseEdge');
  const clearBends = useCommand('clearWaypoints');
  const separate = useCommand('separateEnds');
  const merge = useCommand('mergeEnds');
  const group = useCommand('group');
  // Two lines or more and nothing else: they may be merged.
  const lines = useRead(
    s =>
      s.selection.length > 1 &&
      s.selection.every(id => lookup(s.doc, id)?.kind === 'edge')
  );
  return (
    <>
      <ColourButton colorPicker={colorPicker} />
      {subject === 'node' ? (
        <CommandButton
          value={connected}
          command='addConnectedNode'
          icon={<ConnectorIcon />}
        />
      ) : null}
      {subject === 'edge' ? (
        <>
          <CommandButton
            value={reverse}
            command='reverseEdge'
            icon={<ReverseIcon />}
          />
          <CommandButton
            value={clearBends}
            command='clearWaypoints'
            icon={<StraightenIcon />}
          />
          {separate.enabled ? (
            <CommandButton
              value={separate}
              command='separateEnds'
              icon={<SeparateIcon />}
            />
          ) : null}
        </>
      ) : null}
      {subject === 'many' && lines ? (
        <CommandButton value={merge} command='mergeEnds' icon={<MergeIcon />} />
      ) : subject === 'many' ? (
        <>
          <AlignButton />
          <CommandButton value={group} command='group' icon={<FrameIcon />} />
        </>
      ) : null}
      <CommandButton
        value={duplicate}
        command='duplicate'
        icon={<CopyIcon />}
      />
      <CommandButton
        value={remove}
        command='deleteElements'
        icon={<DeleteIcon />}
      />
      <MoreButton label={words.moreActions} />
    </>
  );
}

/** Opens the context menu's rows for the selection, beside it, as the
 *  ContextMenu key does; focus goes into the menu and back to the canvas
 *  when it closes. */
function MoreButton({ label }: { label: string }): React.JSX.Element {
  const session = useEditorSession();
  const { platform } = useKeymap();
  return (
    <>
      <ToolbarSeparator className='mx-0.5' />
      <BarButton
        data-action='more'
        label={label}
        tooltip='above'
        icon={<MoreIcon />}
        aria-haspopup='menu'
        shortcut={{
          label: formatKeys('Shift+F10', { platform }),
          aria: ariaKeys('Shift+F10', { platform }),
        }}
        onClick={() => {
          session?.openContextMenu();
        }}
      />
    </>
  );
}

/** What is selected, for the bar. */
function useSubject(): SelectionSubject | null {
  return useRead((s): SelectionSubject | null => {
    if (s.selection.length === 0) return null;
    if (s.selection.length > 1) return 'many';
    const found = lookup(s.doc, s.selection[0] as string);
    if (!found) return null;
    return found.kind === 'node'
      ? 'node'
      : found.kind === 'edge'
        ? 'edge'
        : 'many';
  });
}

/**
 * A small bar of actions that floats above the selection on the canvas
 * (below it when there is no room above, inside the view at the top when
 * the selection is larger than the view): the colour, a connected node for
 * one node, reverse and clear bends for one line, align and group for
 * several, duplicate and delete, and a button that opens the context
 * menu's rows. Every action is a command through `useCommand`, off when
 * the policy says no, with its keys in its tooltip. It follows the view
 * and the selection through `useAnchor`, steps aside while something is
 * dragged or typed and comes back after, and is never drawn in a
 * read-only editor. It is not a tab stop on the way through the editor:
 * the shell's `focusFloating` key (Alt+F10) reaches it from the canvas,
 * the arrow keys move along it (mirrored right to left), and Escape goes
 * back to the canvas. It appears with an opacity change only, and with
 * none under reduced motion. It is drawn into the shell's portal, so it
 * keeps the editor's theme and direction.
 */
export function SelectionBar({
  actions,
  colorPicker,
  className,
}: SelectionBarProps): React.JSX.Element | null {
  const words = useEditorLabels();
  const session = useEditorSession();
  const { readOnly } = useAbilities();
  const container = usePortalContainer();
  const dir = Direction.useDirection();
  const touch = usePointerType() === 'touch';
  const subject = useSubject();
  const anchor = useAnchor({
    by: subject && !readOnly ? 'selection' : null,
    side: 'top',
    gap: touch ? TOUCH_GAP : GAP,
    hideWhileEditing: true,
  });
  const element = React.useRef<HTMLDivElement | null>(null);
  const ref = React.useCallback(
    (el: HTMLDivElement | null) => {
      element.current = el;
      anchor.ref(el);
    },
    [anchor.ref]
  );
  // The bar is never a stop on Tab's way through the editor: once focus
  // has left it, its toolbar is drawn afresh with no button holding the
  // tab stop.
  const [round, setRound] = React.useState(0);
  const { keymap } = useKeymap();
  const shown = anchor.side !== null;
  const host = useFloatingPart({
    order: 0,
    element: () => (shown ? element.current : null),
    focus: () => {
      const first = element.current?.querySelector<HTMLElement>(
        '[data-slot=bar-button]'
      );
      if (!shown || !first) return false;
      first.focus();
      return true;
    },
  });
  const defaults =
    subject !== null ? (
      <Actions subject={subject} colorPicker={colorPicker} />
    ) : null;
  const bar = (
    <div
      ref={ref}
      data-slot='selection-bar-anchor'
      className='pointer-events-none z-30'
    >
      {shown && subject !== null ? (
        <Toolbar
          key={round}
          data-slot='selection-bar'
          data-subject={subject}
          aria-label={words.selectionBar}
          dir={dir}
          tabIndex={-1}
          loop
          className={cn(
            'pointer-events-auto min-h-0 gap-0.5 rounded-soft border border-rule-strong bg-ground-raised p-0.5',
            '[animation:lw-fade-in_var(--lw-duration-in)_var(--lw-ease)] motion-reduce:animate-none',
            className
          )}
          onBlur={e => {
            const next = e.relatedTarget as Node | null;
            if (next && e.currentTarget.contains(next)) return;
            // A popover or menu opened from the bar holds focus for it.
            if (
              next instanceof Element &&
              next.closest(
                '[data-slot=popover-content], [data-slot=dropdown-menu-content]'
              )
            )
              return;
            setRound(r => r + 1);
          }}
          onKeyDown={e => {
            // Keys from a popover or menu the bar opened, drawn elsewhere,
            // reach here through React; only the bar's own are its.
            if (
              !(e.target instanceof Node) ||
              !e.currentTarget.contains(e.target)
            )
              return;
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              host?.back() ?? session?.focus();
              return;
            }
            const bound = keymap.find(e.nativeEvent);
            if (
              bound &&
              'action' in bound &&
              bound.action.type === 'host' &&
              bound.action.name === FLOATING_ACTION
            ) {
              e.preventDefault();
              host?.next();
            }
          }}
        >
          {actions ? actions(subject, defaults) : defaults}
        </Toolbar>
      ) : null}
    </div>
  );
  return container ? createPortal(bar, container) : bar;
}
