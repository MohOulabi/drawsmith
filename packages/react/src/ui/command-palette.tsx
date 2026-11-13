/* The command palette: a modal dialog with a field and the list of what
   can be done, filtered as one types (the combobox pattern with a listbox
   popup). Up and Down move, Enter runs and closes, Escape closes, and focus
   goes back to the canvas. It lists the registry's commands that need no
   arguments, the session's own actions, the built-in commands that do need
   one as one entry per sensible argument, and the kit's own: the tools and
   the zooms. Commands run through the canvas's session, which lays out an
   auto layout and gives align and tidy up their boxes. Mod+K on the canvas opens it. */

import { BUILTIN_COMMANDS } from '@drawsmith/core/edit';
import {
  type CommandCall,
  useAction,
  useCommands,
  useCommandValues,
  useEditorSession,
  useKeyAction,
  useTool,
  useViewport,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { composing } from './composing';
import { closeDialog, HIDDEN, onBackdrop } from './dialog';
import { type UiLabels, useUiLabels } from './labels';
import { classOf, dataOf, type PartClassName } from './parts';

/** The name of the key action that opens the palette, bound to Mod+K by
 *  default. */
export const COMMAND_PALETTE_ACTION = 'commandPalette';

/** One thing the palette offers. */
export interface CommandPaletteEntry {
  /** Unique among the entries. */
  readonly id: string;
  /** What the list shows, and what typing matches. */
  readonly label: string;
  /** The shortcut as a person reads it, shown at the end. */
  readonly shortcutLabel?: string | undefined;
  /** The `aria-keyshortcuts` value. */
  readonly ariaKeyShortcuts?: string | undefined;
  /** Whether it can run now. Absent: true. A disabled entry is shown, last,
   *  and does nothing. */
  readonly enabled?: boolean;
  /** Runs it, after the palette has closed and given the canvas focus. */
  run(): void;
}

/** The state of an entry, for `className` and `data-*`. */
export interface CommandPaletteItemState {
  /** The entry the keyboard is on. */
  readonly active: boolean;
  readonly disabled: boolean;
}

/** The state of the palette, for `className`. */
export interface CommandPaletteState {
  /** The search leaves nothing. */
  readonly empty: boolean;
}

/** Props of `CommandPalette`. */
export interface CommandPaletteProps {
  /** Whether it is open, for a host that opens it from its own button.
   *  Absent: it keeps its own state, opened by the `commandPalette` key
   *  action (Mod+K). */
  open?: boolean;
  /** Told when it opens (by its key) or closes. */
  onOpenChange?: (open: boolean) => void;
  /** The entries: a list in place of the defaults, or a function from the
   *  defaults to the list, to add to them or leave some out. */
  entries?:
    | readonly CommandPaletteEntry[]
    | ((
        defaults: readonly CommandPaletteEntry[]
      ) => readonly CommandPaletteEntry[]);
  /** The accessible name. Absent: the kit's `commandPalette` label. */
  label?: string;
  className?: PartClassName<CommandPaletteState>;
  itemClassName?: PartClassName<CommandPaletteItemState>;
  style?: CSSProperties;
}

/** The built-in commands a person runs on the selection with no other
 *  arguments. A command registered with `args` is listed when it needs
 *  none, and one registered without saying is taken to need none. Delete
 *  is the session's own action, so its command is left out. */
const ARGUMENT_FREE: readonly string[] = [
  'duplicate',
  'group',
  'ungroup',
  'frameSelection',
  'bringForward',
  'sendBackward',
  'bringToFront',
  'sendToBack',
  'setLocked',
  'setHidden',
  'setCollapsed',
  'connectSelected',
  'clearWaypoints',
  'tidy',
  'tidySelection',
  'autoLayout',
  'autoLayoutSelection',
  'toggleGrid',
];

/** The built-in commands that take an argument, one entry for each
 *  argument a person would look for, with the kit's word for it. */
const WITH_ARGUMENTS: readonly (readonly [
  keyof UiLabels,
  string,
  Record<string, unknown>,
])[] = [
  ['alignLeft', 'align', { edge: 'left' }],
  ['alignCenter', 'align', { edge: 'center' }],
  ['alignRight', 'align', { edge: 'right' }],
  ['alignTop', 'align', { edge: 'top' }],
  ['alignMiddle', 'align', { edge: 'middle' }],
  ['alignBottom', 'align', { edge: 'bottom' }],
  ['distributeAcross', 'distribute', { axis: 'h' }],
  ['distributeDown', 'distribute', { axis: 'v' }],
  ['flowDown', 'setDirection', { direction: 'TB' }],
  ['flowUp', 'setDirection', { direction: 'BT' }],
  ['flowRight', 'setDirection', { direction: 'LR' }],
  ['flowLeft', 'setDirection', { direction: 'RL' }],
  ['straightLines', 'styleSelection', { style: { routing: 'straight' } }],
  ['squareLines', 'styleSelection', { style: { routing: 'orthogonal' } }],
  ['curvedLines', 'styleSelection', { style: { routing: 'curved' } }],
  ['autoLayoutDown', 'autoLayout', { direction: 'TB' }],
  ['autoLayoutUp', 'autoLayout', { direction: 'BT' }],
  ['autoLayoutRight', 'autoLayout', { direction: 'LR' }],
  ['autoLayoutLeft', 'autoLayout', { direction: 'RL' }],
];

/** The calls for `WITH_ARGUMENTS`. Align and distribute are given the
 *  drawn boxes by the session they run through. */
const GIVEN: readonly CommandCall[] = WITH_ARGUMENTS.map(([, name, args]) => ({
  name,
  args,
}));

/** Text as it is matched: accents and case ignored. */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/**
 * The entries that match `query`, in the order shown: every typed word
 * must appear in the label (case and accents ignored); among those that
 * can run, the ones whose label starts with what was typed come first,
 * then the rest; disabled entries follow in the same way. Otherwise the
 * order given is kept.
 */
export function filterEntries(
  entries: readonly CommandPaletteEntry[],
  query: string
): CommandPaletteEntry[] {
  const q = fold(query).trim().replace(/\s+/g, ' ');
  const words = q ? q.split(' ') : [];
  const ranked: [number, number, CommandPaletteEntry][] = [];
  entries.forEach((entry, i) => {
    const label = fold(entry.label);
    if (!words.every(w => label.includes(w))) return;
    const rank =
      (entry.enabled === false ? 2 : 0) + (q && label.startsWith(q) ? 0 : 1);
    ranked.push([rank, i, entry]);
  });
  return ranked.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(r => r[2]);
}

/** The palette's own entries, for a host that builds its list from them:
 *  the session's actions, the registry's commands, the commands with
 *  arguments, the tools and the zooms. Read while the palette is open. */
function useDefaultEntries(): readonly CommandPaletteEntry[] {
  const words = useUiLabels();
  const listed = useCommands();
  const { tools, setTool } = useTool();
  const view = useViewport();
  const actions = [
    useAction('undo'),
    useAction('redo'),
    useAction('delete'),
    useAction('selectAll'),
    useAction('escape'),
    useAction('selectConnected'),
    useAction('selectReachable'),
    useAction('copyStyle'),
    useAction('pasteStyle'),
    useAction('selectNext'),
    useAction('selectPrevious'),
    useAction('extendNext'),
    useAction('extendPrevious'),
    useAction('selectLeft'),
    useAction('selectRight'),
    useAction('selectUp'),
    useAction('selectDown'),
    useAction('selectInside'),
    useAction('selectOutside'),
    useAction('followEdge'),
  ];
  const actionKey = actions
    .map(a => `${a.enabled}:${a.label}:${a.shortcut?.keys}`)
    .join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `actionKey` says when the actions changed.
  const fromActions = useMemo(
    () =>
      actions.map(
        (a): CommandPaletteEntry => ({
          id: `action:${a.name}`,
          label: a.label,
          shortcutLabel: a.shortcut?.label,
          ariaKeyShortcuts: a.shortcut?.aria,
          enabled: a.enabled,
          run: () => {
            a.run();
          },
        })
      ),
    [actionKey]
  );

  const calls = useMemo((): CommandCall[] => {
    const plain = listed
      .filter(c =>
        c.takesArgs !== undefined
          ? !c.takesArgs
          : !Object.hasOwn(BUILTIN_COMMANDS, c.name) ||
            ARGUMENT_FREE.includes(c.name)
      )
      .map(c => ({ name: c.name }));
    return [...plain, ...GIVEN];
  }, [listed]);
  const values = useCommandValues(calls);

  return useMemo(() => {
    const plainCount = calls.length - WITH_ARGUMENTS.length;
    const commands = values.map((v, i): CommandPaletteEntry => {
      const named =
        i >= plainCount ? WITH_ARGUMENTS[i - plainCount] : undefined;
      const word = named ? words[named[0]] : undefined;
      return {
        id: named ? `command:${named[0]}` : `command:${v.name}`,
        label: typeof word === 'string' ? word : v.label,
        shortcutLabel: v.shortcut?.label,
        ariaKeyShortcuts: v.shortcut?.aria,
        enabled: v.enabled,
        run: () => {
          v.run();
        },
      };
    });
    const own: CommandPaletteEntry[] = [
      ...tools.map(t => ({
        id: `tool:${t.name}`,
        label: t.label,
        run: () => setTool(t.name),
      })),
      { id: 'view:fit', label: words.fit, run: () => view.fit() },
      {
        id: 'view:fit-selection',
        label: words.fitSelection,
        run: () => view.fitSelection(),
      },
      { id: 'view:100', label: words.zoomActual, run: () => view.zoomTo(1) },
      {
        id: 'view:in',
        label: words.zoomIn,
        enabled: view.canZoomIn,
        run: () => view.zoomIn(),
      },
      {
        id: 'view:out',
        label: words.zoomOut,
        enabled: view.canZoomOut,
        run: () => view.zoomOut(),
      },
    ];
    return [...fromActions, ...commands, ...own];
  }, [fromActions, values, calls, words, tools, setTool, view]);
}

/** The open palette: the field, the list and the count said aloud. */
function PaletteBody(props: {
  label: string;
  entries: CommandPaletteProps['entries'];
  itemClassName: CommandPaletteProps['itemClassName'];
  onState(state: CommandPaletteState): void;
  onChoose(entry: CommandPaletteEntry | null): void;
}): ReactElement {
  const words = useUiLabels();
  const defaults = useDefaultEntries();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const all = useMemo(() => {
    const given = props.entries;
    if (given === undefined) return defaults;
    return typeof given === 'function' ? given(defaults) : given;
  }, [props.entries, defaults]);
  const shown = useMemo(() => filterEntries(all, query), [all, query]);
  const at = Math.min(active, Math.max(shown.length - 1, 0));
  const empty = shown.length === 0;
  const optionId = (i: number) => `${id}-option-${i}`;
  const { onState } = props;
  useLayoutEffect(() => onState({ empty }), [empty, onState]);

  // The option the keyboard is on stays in sight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the active option is read from the page whenever it may have changed.
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[data-active]');
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [at, shown]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const last = shown.length - 1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (last < 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((at + step + shown.length) % shown.length);
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      setActive(e.key === 'PageDown' ? Math.max(last, 0) : 0);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (composing(e.nativeEvent)) return;
      const entry = shown[at];
      if (entry && entry.enabled !== false) props.onChoose(entry);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      props.onChoose(null);
    }
  };

  return (
    <>
      <input
        type='text'
        role='combobox'
        className='drawsmith-ui-command-field'
        aria-label={words.commandSearch}
        aria-expanded='true'
        aria-controls={`${id}-list`}
        aria-autocomplete='list'
        aria-activedescendant={empty ? undefined : optionId(at)}
        placeholder={words.commandPlaceholder}
        autoComplete='off'
        // biome-ignore lint/a11y/noAutofocus: the palette opens to be typed into
        autoFocus
        spellCheck={false}
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      <div
        ref={list}
        id={`${id}-list`}
        role='listbox'
        aria-label={props.label}
        className='drawsmith-ui-command-list'
      >
        {shown.map((entry, i) => {
          const state: CommandPaletteItemState = {
            active: i === at,
            disabled: entry.enabled === false,
          };
          return (
            // The field keeps focus and names the option the keyboard is on
            // with aria-activedescendant, so options take no focus.
            // biome-ignore lint/a11y/useFocusableInteractive: see above
            // biome-ignore lint/a11y/useKeyWithClickEvents: see above
            <div
              key={entry.id}
              id={optionId(i)}
              role='option'
              aria-selected={state.active}
              aria-disabled={state.disabled || undefined}
              aria-keyshortcuts={entry.ariaKeyShortcuts}
              data-id={entry.id}
              {...dataOf(state)}
              className={classOf(
                'drawsmith-ui-command-item',
                props.itemClassName,
                state
              )}
              onPointerMove={() => {
                if (i !== at) setActive(i);
              }}
              onClick={() => {
                if (!state.disabled) props.onChoose(entry);
              }}
            >
              <span className='drawsmith-ui-command-label'>{entry.label}</span>
              {entry.shortcutLabel ? (
                <span
                  className='drawsmith-ui-command-keys'
                  aria-hidden='true'
                  dir='ltr'
                >
                  {entry.shortcutLabel}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {empty ? (
        <p className='drawsmith-ui-command-empty'>{words.noCommands}</p>
      ) : null}
      <div role='status' style={HIDDEN}>
        {query ? words.commandsShown(shown.length) : ''}
      </div>
    </>
  );
}

/**
 * The command palette for the canvas under the same `EditorRoot`, in a modal
 * `<dialog>`: a field that filters the list as one types, Up and Down to
 * move, Enter to run and close, Escape to close, after which the canvas
 * has focus again. Mod+K on the canvas opens it (the `commandPalette` key
 * action, which a host may bind to other keys); a host's own button opens
 * it through `open` and `onOpenChange`.
 */
export function CommandPalette(props: CommandPaletteProps): ReactElement {
  const words = useUiLabels();
  const editor = useEditorSession();
  const [own, setOwn] = useState(false);
  const open = props.open ?? own;
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<CommandPaletteState>({ empty: false });
  const latest = useRef(props.onOpenChange);
  latest.current = props.onOpenChange;
  const change = (next: boolean) => {
    setOwn(next);
    latest.current?.(next);
  };
  const changeRef = useRef(change);
  changeRef.current = change;
  const isOpen = useRef(open);
  isOpen.current = open;

  // The key opens it, but not while a label is being typed into.
  useKeyAction(COMMAND_PALETTE_ACTION, () => {
    if (editor?.getOverlay().field) return false;
    changeRef.current(true);
    return true;
  });

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    } else if (!open && el.open) closeDialog(el);
  }, [open]);

  // However it closes (Escape in the browser, a host, a choice), the
  // canvas has focus again.
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const closed = () => {
      editor?.focus();
      if (isOpen.current) changeRef.current(false);
      isOpen.current = false;
    };
    el.addEventListener('close', closed);
    return () => el.removeEventListener('close', closed);
  }, [editor]);

  const choose = (entry: CommandPaletteEntry | null) => {
    isOpen.current = false;
    const el = dialog.current;
    if (el?.open) closeDialog(el);
    changeRef.current(false);
    editor?.focus();
    entry?.run();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a press on the backdrop closes it; Escape does the same from the keyboard
    <dialog
      ref={dialog}
      aria-label={props.label ?? words.commandPalette}
      className={classOf(
        'drawsmith-ui-command-palette',
        props.className,
        state
      )}
      {...dataOf(state)}
      style={props.style}
      onClick={e => {
        if (onBackdrop(e)) choose(null);
      }}
    >
      {open ? (
        <PaletteBody
          label={props.label ?? words.commandPalette}
          entries={props.entries}
          itemClassName={props.itemClassName}
          onState={setState}
          onChoose={choose}
        />
      ) : null}
    </dialog>
  );
}
