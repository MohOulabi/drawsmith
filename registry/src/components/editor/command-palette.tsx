'use client';

import { BUILTIN_COMMANDS } from '@drawsmith/core/edit';
import {
  type ActionValue,
  COMMAND_PALETTE_ACTION,
  CONNECT_MANY_TOOL,
  CONNECT_TOOL,
  type CommandCall,
  type CommandValue,
  useAbilities,
  useAction,
  useCommand,
  useCommands,
  useEdge,
  useEditorSession,
  useKeyAction,
  useSelection,
  useTool,
  useViewport,
} from '@drawsmith/react/edit';
import * as React from 'react';
import {
  ALIGN_CALLS,
  CONNECTED_CALLS,
  FLIP_CALLS,
  FRAME_CALLS,
  LAYOUT_CALLS,
  LINE_CALLS,
  type NamedCall,
  TREE_CALLS,
} from '@/components/editor/arrange';
import { useFocusBack } from '@/components/editor/focus-back';
import {
  type CommandGroupName,
  useEditorLabels,
} from '@/components/editor/labels';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMatch,
  CommandShortcut,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';

/** One thing the palette offers. */
export interface PaletteEntry {
  /** Unique among the entries. */
  readonly id: string;
  /** What the row shows and what typing matches. */
  readonly label: string;
  /** Other words typing finds it by, besides its label. */
  readonly also?: readonly string[];
  /** The group it is listed under. */
  readonly group: CommandGroupName;
  /** Its keys, as shown and for `aria-keyshortcuts`. */
  readonly shortcut?: { readonly label: string; readonly aria: string };
  /** Whether it would do anything now. Absent: true. */
  readonly enabled?: boolean;
  /** Does it, once the palette has closed. */
  run(): void;
}

/** The built-in commands a person runs on the selection with no other
 *  arguments, by the group they are listed under. */
const PLAIN: Readonly<Record<string, CommandGroupName>> = {
  deleteElements: 'edit',
  duplicate: 'edit',
  group: 'arrange',
  ungroup: 'arrange',
  frameSelection: 'arrange',
  bringForward: 'arrange',
  sendBackward: 'arrange',
  bringToFront: 'arrange',
  sendToBack: 'arrange',
  setLocked: 'edit',
  setHidden: 'edit',
  setCollapsed: 'edit',
  connectSelected: 'edit',
  addChild: 'edit',
  addSibling: 'edit',
  indent: 'edit',
  outdent: 'edit',
  clearWaypoints: 'lines',
  reverseEdge: 'lines',
  mergeEnds: 'lines',
  separateEnds: 'lines',
  matchSize: 'arrange',
  tidy: 'layout',
  tidySelection: 'layout',
  autoLayout: 'layout',
  autoLayoutSelection: 'layout',
  toggleGrid: 'view',
};

/** The session's actions listed under Edit; the rest move the
 *  selection and are listed under Select. */
const EDIT_ACTIONS: readonly string[] = [
  'undo',
  'redo',
  'copyStyle',
  'pasteStyle',
];

const NAMED: readonly (readonly [NamedCall, CommandGroupName])[] = [
  ...CONNECTED_CALLS.map(c => [c, 'edit'] as const),
  ...TREE_CALLS.map(c => [c, 'edit'] as const),
  ...FRAME_CALLS.map(c => [c, 'arrange'] as const),
  ...ALIGN_CALLS.map(c => [c, 'arrange'] as const),
  ...FLIP_CALLS.map(c => [c, 'arrange'] as const),
  ...LAYOUT_CALLS.map(c => [c, 'layout'] as const),
  ...LINE_CALLS.map(c => [c, 'lines'] as const),
];

const GROUP_ORDER: readonly CommandGroupName[] = [
  'edit',
  'select',
  'arrange',
  'layout',
  'lines',
  'tools',
  'view',
  'more',
];

/** The session's actions as entries. They are read on each render,
 *  which is only while the palette is open. */
function useActionEntries(): readonly PaletteEntry[] {
  const values: readonly ActionValue[] = [
    useAction('undo'),
    useAction('redo'),
    useAction('copyStyle'),
    useAction('pasteStyle'),
    useAction('selectAll'),
    useAction('escape'),
    useAction('selectConnected'),
    useAction('selectReachable'),
    useAction('selectContents'),
    useAction('selectNodes'),
    useAction('selectEdges'),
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
  return values.map(a => ({
    id: `action:${a.name}`,
    label: a.label,
    group: EDIT_ACTIONS.includes(a.name) ? 'edit' : 'select',
    ...(a.shortcut ? { shortcut: a.shortcut } : {}),
    enabled: a.enabled,
    run: () => {
      a.run();
    },
  }));
}

/** Everything the palette offers: the session's actions, every
 *  argument-free command of the registry, the built-in commands with the
 *  arguments a person looks for, the tools and the zooms. */
function useEntries(): readonly PaletteEntry[] {
  const words = useEditorLabels();
  const listed = useCommands();
  const { tools, setTool } = useTool();
  const can = useAbilities();
  const view = useViewport();
  const actions = useActionEntries();
  const zoomToSelection = useAction('fitSelection');
  // Giving a line's label back is offered only while the one selected
  // line has a label placed by hand, as its menu offers it.
  const { ids } = useSelection();
  const line = ids.length === 1 ? (ids[0] as string) : '';
  const placed = useEdge(line)?.labelAt !== undefined;
  const resetPlace = useCommand('setLabelAt', { id: line, at: null });

  const calls = React.useMemo((): CommandCall[] => {
    const plain = listed
      .filter(c =>
        c.takesArgs !== undefined
          ? !c.takesArgs
          : !Object.hasOwn(BUILTIN_COMMANDS, c.name) ||
            Object.hasOwn(PLAIN, c.name)
      )
      .map(c => ({ name: c.name }));
    const registered = new Set(listed.map(c => c.name));
    const named = NAMED.filter(([c]) => registered.has(c.name)).map(([c]) => c);
    return [...plain, ...named];
  }, [listed]);
  const values = useCommands(calls);

  return React.useMemo(() => {
    const named = new Map(NAMED.map(([c, g]) => [c, g]));
    const commands = values.map((v: CommandValue, i): PaletteEntry => {
      const call = calls[i] as CommandCall;
      const isNamed = 'word' in call;
      const namedCall = call as NamedCall;
      return {
        id: isNamed ? `command:${namedCall.id}` : `command:${v.name}`,
        label: isNamed ? words[namedCall.word] : v.label,
        // An arrange command reads otherwise when its next run would
        // cross the lines: either wording finds it.
        ...(!isNamed && v.searchLabels.length > 1
          ? { also: v.searchLabels }
          : {}),
        group: isNamed
          ? (named.get(namedCall) ?? 'more')
          : (PLAIN[v.name] ?? 'more'),
        ...(v.shortcut ? { shortcut: v.shortcut } : {}),
        enabled: v.enabled,
        run: () => {
          v.run();
        },
      };
    });
    // Clear bends is offered only while a selected line has bends, as
    // a line's menu offers it.
    const offered = commands.filter(
      c => !(c.id === 'command:clearWaypoints' && c.enabled === false)
    );
    const own: PaletteEntry[] = [
      ...tools.map(
        (t): PaletteEntry => ({
          id: `tool:${t.name}`,
          label: t.label,
          group: 'tools',
          // The connect tools are off while connecting is.
          ...(t.name === CONNECT_TOOL || t.name === CONNECT_MANY_TOOL
            ? { enabled: can.connect }
            : {}),
          run: () => setTool(t.name),
        })
      ),
      {
        id: 'view:fit',
        label: words.fit,
        group: 'view',
        run: () => view.fit(),
      },
      {
        id: 'view:fit-selection',
        label: zoomToSelection.label,
        group: 'view',
        ...(zoomToSelection.shortcut
          ? { shortcut: zoomToSelection.shortcut }
          : {}),
        enabled: zoomToSelection.enabled,
        run: () => {
          zoomToSelection.run();
        },
      },
      {
        id: 'view:actual',
        label: words.zoomActual,
        group: 'view',
        run: () => view.zoomTo(1),
      },
      {
        id: 'view:in',
        label: words.zoomIn,
        group: 'view',
        enabled: view.canZoomIn,
        run: () => view.zoomIn(),
      },
      {
        id: 'view:out',
        label: words.zoomOut,
        group: 'view',
        enabled: view.canZoomOut,
        run: () => view.zoomOut(),
      },
    ];
    if (placed)
      own.push({
        id: 'command:resetLabelPlace',
        label: words.resetLabelPlace,
        group: 'lines',
        enabled: resetPlace.enabled,
        run: () => {
          resetPlace.run();
        },
      });
    return [...actions, ...offered, ...own];
  }, [
    placed,
    resetPlace,
    actions,
    values,
    calls,
    words,
    tools,
    setTool,
    view,
    can,
    zoomToSelection,
  ]);
}

/** Text as it is matched: accents and case ignored. */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/** The open palette's list: entries grouped, filtered by every typed word
 *  (case and accents ignored), those that can run before those that
 *  cannot, the matched letters marked. */
function PaletteBody({
  entries,
  onChoose,
}: {
  entries: readonly PaletteEntry[];
  onChoose(entry: PaletteEntry): void;
}): React.JSX.Element {
  const words = useEditorLabels();
  const [query, setQuery] = React.useState('');
  const typed = fold(query).trim().replace(/\s+/g, ' ');
  const parts = typed ? typed.split(' ') : [];
  const shown = entries.filter(e => {
    // Any one of its wordings holding every typed word.
    return [e.label, ...(e.also ?? [])].some(l => {
      const label = fold(l);
      return parts.every(p => label.includes(p));
    });
  });
  const groups = GROUP_ORDER.flatMap(group => {
    const own = shown.filter(e => e.group === group);
    // Those that would do something first, in the order given.
    own.sort(
      (a, b) => Number(a.enabled === false) - Number(b.enabled === false)
    );
    return own.length ? [[group, own] as const] : [];
  });
  return (
    <>
      <CommandInput
        aria-label={words.searchCommands}
        placeholder={words.searchCommands}
        value={query}
        onValueChange={setQuery}
        end={<Kbd>{words.escapeKey}</Kbd>}
      />
      {/* The list is named in the editor's words, not the library's. */}
      <CommandList label={words.palette}>
        <CommandEmpty>{words.noCommands}</CommandEmpty>
        {groups.map(([group, list]) => (
          <CommandGroup key={group} heading={words.commandGroups[group]}>
            {list.map(entry => (
              <CommandItem
                key={entry.id}
                value={entry.id}
                data-id={entry.id}
                disabled={entry.enabled === false}
                aria-keyshortcuts={entry.shortcut?.aria}
                onSelect={() => onChoose(entry)}
              >
                <CommandMatch text={entry.label} query={query.trim()} />
                {entry.shortcut ? (
                  <CommandShortcut>{entry.shortcut.label}</CommandShortcut>
                ) : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
      <div role='status' className='sr-only'>
        {query ? words.commandsFound(shown.length) : ''}
      </div>
    </>
  );
}

/** What `CommandPalette` takes. */
export interface CommandPaletteProps {
  /** Whether it is open, for a host that opens it from its own button.
   *  Absent: it keeps its own state, opened by the key the keymap binds
   *  to `commandPalette` (Mod+K). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The entries: a list in place of the defaults, or a function from the
   *  defaults to the list. */
  entries?:
    | readonly PaletteEntry[]
    | ((defaults: readonly PaletteEntry[]) => readonly PaletteEntry[]);
  /** Classes for the dialog, after its own. */
  className?: string;
}

/** The entries, read only while the palette is open. */
function OpenPalette({
  entries,
  onChoose,
}: {
  entries: CommandPaletteProps['entries'];
  onChoose(entry: PaletteEntry): void;
}): React.JSX.Element {
  const defaults = useEntries();
  const all =
    entries === undefined
      ? defaults
      : typeof entries === 'function'
        ? entries(defaults)
        : entries;
  return <PaletteBody entries={all} onChoose={onChoose} />;
}

/**
 * The command palette on the registry's command dialog: every
 * argument-free command, the session's actions, align and distribute, the
 * directions and auto layouts, the tools and the zooms, grouped, each with
 * its keys. Typing filters it and marks the letters that match; Up and
 * Down move, Enter runs and closes, Escape closes, and focus goes back to
 * where it was. Mod+K on the canvas opens it, through the host action the
 * keymap binds; a host's own button opens it through `open`.
 */
export function CommandPalette({
  open,
  onOpenChange,
  entries,
  className,
}: CommandPaletteProps): React.JSX.Element {
  const words = useEditorLabels();
  const editor = useEditorSession();
  const focusBack = useFocusBack();
  const [own, setOwn] = React.useState(false);
  const shown = open ?? own;
  const change = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  const latest = React.useRef(change);
  latest.current = change;

  // The key opens it, but not while a label is being typed into.
  useKeyAction(COMMAND_PALETTE_ACTION, () => {
    if (editor?.getOverlay().field) return false;
    latest.current(true);
    return true;
  });

  return (
    <CommandDialog
      open={shown}
      onOpenChange={change}
      title={words.palette}
      description={words.paletteHint}
      commandProps={{ shouldFilter: false, loop: true }}
      onCloseAutoFocus={focusBack}
      {...(className ? { className } : {})}
    >
      {shown ? (
        <OpenPalette
          entries={entries}
          onChoose={entry => {
            change(false);
            // Run once the dialog has given focus back, so a command that
            // moves focus (one that adds and names a node) keeps it.
            requestAnimationFrame(() => entry.run());
          }}
        />
      ) : null}
    </CommandDialog>
  );
}
