/* The layers panel: the tree of `useLayers`, front first, as a WAI-ARIA
   tree. It is one tab stop that names the row the keyboard is on with
   aria-activedescendant: Up and Down move, Home and End go to the ends,
   typing goes to a row by name, Right opens a group or frame and Left
   closes it (mirrored right to left), Enter or Space selects (with Shift,
   Cmd or Ctrl, adds or takes out), F2 renames, Alt with Up or Down moves
   the row one place in paint order, and the editor's chords for hiding
   and locking, as the keymap in force binds them, act on the row. Only the rows in view are in the page,
   and a row draws again only when what it shows changes, so a diagram of
   thousands of elements stays smooth. */

import type { Id } from '@drawsmith/core';
import { relabel, renameGroup } from '@drawsmith/core/edit';
import {
  type LayerItem,
  type LayersValue,
  useDiagramStore,
  useKeymap,
  useLayers,
  useRunCommand,
  useSelection,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { composing } from './composing';
import { isRtl } from './floating';
import { UiIcon } from './icons';
import { type UiLabels, useUiLabels } from './labels';
import { type Typed, typeahead } from './menu';
import { classOf, dataOf, type PartClassName } from './parts';

/** Rows drawn beyond each end of the view, so a quick scroll shows no
 *  gap. */
const OVERSCAN = 6;
/** The height taken before the panel is measured. */
const UNMEASURED = 480;
/** How far each level of the tree is set in, in pixels. */
const INDENT = 16;
/** How far a press moves before it is a drag. */
const DRAG_SLOP = 4;

/** One row as shown: an element, how deep it sits and where. */
interface Row {
  readonly item: LayerItem;
  readonly depth: number;
  readonly parent: Id | null;
  /** How many rows share its parent, and its place among them. */
  readonly size: number;
  readonly pos: number;
  readonly open: boolean;
}

/** The rows shown, front first, and the group round every element. */
function flatten(
  items: readonly LayerItem[],
  closed: ReadonlySet<Id>
): { rows: Row[]; parents: Map<Id, Id> } {
  const rows: Row[] = [];
  const parents = new Map<Id, Id>();
  const walk = (
    list: readonly LayerItem[],
    depth: number,
    parent: Id | null,
    shown: boolean
  ) => {
    const n = list.length;
    for (let i = n - 1; i >= 0; i--) {
      const item = list[i] as LayerItem;
      if (parent !== null) parents.set(item.id, parent);
      const open = !closed.has(item.id);
      if (shown) rows.push({ item, depth, parent, size: n, pos: n - i, open });
      if (item.children.length > 0)
        walk(item.children, depth + 1, item.id, shown && open);
    }
  };
  walk(items, 0, null, true);
  return { rows, parents };
}

/** The state of a row, for `rowClassName`, `data-*` and `renderRow`. */
export interface LayerRowState {
  readonly selected: boolean;
  readonly hidden: boolean;
  readonly locked: boolean;
  /** A group or frame whose rows are shown. */
  readonly open: boolean;
  /** The row the keyboard is on. */
  readonly active: boolean;
  /** Being renamed. */
  readonly renaming: boolean;
}

/** What a row is given besides its element; one object kept for the
 *  panel's life, so rows do not draw again when it changes. */
interface RowControls {
  words: UiLabels;
  shortcuts: { hide: string | undefined; lock: string | undefined };
  layers: LayersValue;
  rowClassName: PartClassName<LayerRowState> | undefined;
  renderRow: ((item: LayerItem, state: LayerRowState) => ReactNode) | undefined;
  select(id: Id, extend: boolean): void;
  toggle(id: Id): void;
  rename(item: LayerItem, text: string | null): void;
  startRename(id: Id): void;
  press(event: PointerEvent<HTMLElement>, index: number): void;
}

interface RowProps {
  item: LayerItem;
  index: number;
  rowId: string;
  depth: number;
  size: number;
  pos: number;
  height: number;
  open: boolean;
  active: boolean;
  renaming: boolean;
  controls: RowControls;
}

/** `useLayers` keeps a row that did not change as the same object, so a
 *  row compares its element by identity. */
function sameRow(a: RowProps, b: RowProps): boolean {
  return (
    a.item === b.item &&
    a.index === b.index &&
    a.depth === b.depth &&
    a.size === b.size &&
    a.pos === b.pos &&
    a.height === b.height &&
    a.open === b.open &&
    a.active === b.active &&
    a.renaming === b.renaming &&
    a.controls === b.controls
  );
}

const KIND_ICONS = { node: 'node', edge: 'route', group: 'frame' } as const;

/** One row: its place in the tree, a picture of its kind, its name and
 *  the buttons that hide and lock it. */
const LayerRow = memo(function LayerRow(props: RowProps): ReactElement {
  const { item, controls: c } = props;
  const { words } = c;
  const group = item.children.length > 0;
  const state: LayerRowState = {
    selected: item.selected,
    hidden: item.hidden,
    locked: item.locked,
    open: group && props.open,
    active: props.active,
    renaming: props.renaming,
  };
  const toggle = (
    label: string,
    pressed: boolean,
    icon: 'hide' | 'show' | 'lock' | 'unlock',
    keys: string | undefined,
    act: () => void
  ) => (
    <button
      type='button'
      tabIndex={-1}
      className='drawsmith-ui-layer-toggle'
      aria-label={label}
      aria-pressed={pressed}
      aria-keyshortcuts={keys}
      {...(pressed ? { 'data-pressed': '' } : {})}
      // The tree keeps focus, so the keys go on working.
      onMouseDown={e => e.preventDefault()}
      onPointerDown={e => e.stopPropagation()}
      onClick={e => {
        e.stopPropagation();
        act();
      }}
    >
      <UiIcon name={icon} />
    </button>
  );
  return (
    // The tree has focus and names this row with aria-activedescendant,
    // so rows take no focus and their keys are the tree's.
    // biome-ignore lint/a11y/useFocusableInteractive: see above
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above
    <div
      id={props.rowId}
      role='treeitem'
      aria-label={item.name}
      aria-level={props.depth + 1}
      aria-setsize={props.size}
      aria-posinset={props.pos}
      aria-selected={item.selected}
      aria-expanded={group ? props.open : undefined}
      data-id={item.id}
      data-kind={item.kind}
      {...dataOf(state)}
      className={classOf('drawsmith-ui-layer', c.rowClassName, state)}
      style={{
        position: 'absolute',
        insetInline: 0,
        insetBlockStart: props.index * props.height,
        blockSize: props.height,
        paddingInlineStart: 4 + props.depth * INDENT,
        display: 'flex',
        alignItems: 'center',
        boxSizing: 'border-box',
      }}
      onPointerDown={e => c.press(e, props.index)}
      onClick={e => c.select(item.id, e.shiftKey || e.metaKey || e.ctrlKey)}
      onDoubleClick={() => c.startRename(item.id)}
    >
      {/* The keys open and close a group; this is for the pointer. */}
      <span
        className='drawsmith-ui-layer-twisty'
        aria-hidden='true'
        onPointerDown={e => e.stopPropagation()}
        onClick={e => {
          e.stopPropagation();
          if (group) c.toggle(item.id);
        }}
      >
        {group ? (
          <UiIcon name={props.open ? 'more' : 'next'} size={14} />
        ) : null}
      </span>
      <UiIcon
        name={KIND_ICONS[item.kind]}
        className='drawsmith-ui-layer-kind'
      />
      {props.renaming ? (
        <RenameField item={item} controls={c} />
      ) : (
        <span className='drawsmith-ui-layer-name'>
          {c.renderRow?.(item, state) ?? item.name}
        </span>
      )}
      {toggle(
        words.hide,
        item.hidden,
        item.hidden ? 'hide' : 'show',
        c.shortcuts.hide,
        () => c.layers.setHidden(item.id)
      )}
      {toggle(
        words.lock,
        item.locked,
        item.locked ? 'lock' : 'unlock',
        c.shortcuts.lock,
        () => c.layers.setLocked(item.id, !item.locked)
      )}
    </div>
  );
}, sameRow);

/** The name being typed in place: Enter or leaving it renames, Escape
 *  leaves the name as it was. */
function RenameField(props: {
  item: LayerItem;
  controls: RowControls;
}): ReactElement {
  const { item, controls } = props;
  const done = useRef(false);
  const finish = (text: string | null) => {
    if (done.current) return;
    done.current = true;
    controls.rename(item, text);
  };
  return (
    <input
      className='drawsmith-ui-input drawsmith-ui-layer-rename'
      aria-label={controls.words.rename(item.name)}
      defaultValue={item.name}
      dir='auto'
      // biome-ignore lint/a11y/noAutofocus: the field opens because the person asked to rename
      autoFocus
      onFocus={e => e.currentTarget.select()}
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter' && !composing(e.nativeEvent)) {
          e.preventDefault();
          finish(e.currentTarget.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(null);
        }
      }}
      onBlur={e => finish(e.currentTarget.value)}
    />
  );
}

/** The state of the panel, for `className`. */
export interface LayersPanelState {
  /** The diagram has no elements. */
  readonly empty: boolean;
}

/** Props of `LayersPanel`. */
export interface LayersPanelProps {
  /** The accessible name. Absent: the kit's `layers` label. */
  label?: string;
  /** Each row's height in pixels; every row is this tall. Default 32, or
   *  44 on a touch screen. */
  rowHeight?: number;
  /** What a row shows in place of its element's name. */
  renderRow?: (item: LayerItem, state: LayerRowState) => ReactNode;
  className?: PartClassName<LayersPanelState>;
  /** For each row. Pass a stable value: rows draw again when it
   *  changes. */
  rowClassName?: PartClassName<LayerRowState>;
  style?: CSSProperties;
}

function defaultRowHeight(): number {
  return typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches
    ? 44
    : 32;
}

/**
 * The elements of the diagram under the same `EditorRoot` as a tree, front
 * first: groups and frames hold their members, and each row shows the
 * element's name, a picture of its kind, and buttons that hide and lock
 * it. A click selects (Shift, Cmd or Ctrl adds or takes out), the
 * canvas's selection shows here, and a row selected on the canvas is
 * scrolled into view. A double click or F2 renames in place; dragging a
 * row among its neighbours, or Alt with Up or Down, moves it in paint
 * order.
 */
export function LayersPanel(props: LayersPanelProps): ReactElement {
  const words = useUiLabels();
  const layers = useLayers();
  const { ids } = useSelection();
  const store = useDiagramStore();
  const { keymap } = useKeymap();
  const commands = useRunCommand();
  const [closed, setClosed] = useState<ReadonlySet<Id>>(() => new Set());
  const [active, setActive] = useState<Id | null>(null);
  const [renaming, setRenaming] = useState<Id | null>(null);
  const [scroll, setScroll] = useState(0);
  const [height, setHeight] = useState(0);
  const [drop, setDrop] = useState<{ at: number; after: boolean } | null>(null);
  const [coarse] = useState(defaultRowHeight);
  const rowHeight = props.rowHeight ?? coarse;
  const tree = useRef<HTMLDivElement>(null);
  const typed = useRef<Typed>({ text: '', at: 0 });
  const mine = useRef<string | null>(null);
  const want = useRef<Id | null>(null);
  const dragged = useRef(false);
  const id = useId();
  const rowId = (key: Id) => `${id}-${encodeURIComponent(key)}`;

  const { rows, parents } = useMemo(
    () => flatten(layers.items, closed),
    [layers.items, closed]
  );
  const index = useMemo(
    () => new Map(rows.map((r, i) => [r.item.id, i])),
    [rows]
  );

  useLayoutEffect(() => {
    const el = tree.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight);
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  /** Scrolls the panel so row `i` is in view, without moving focus. */
  const reveal = (i: number) => {
    const el = tree.current;
    if (!el || i < 0) return;
    const top = i * rowHeight;
    const view = el.clientHeight || UNMEASURED;
    let next = el.scrollTop;
    if (top < next) next = top;
    else if (top + rowHeight > next + view) next = top + rowHeight - view;
    if (next !== el.scrollTop) el.scrollTop = next;
    setScroll(next);
  };

  // A selection made elsewhere, on the canvas or by a host: open the
  // groups round it, and bring its first row into view.
  const selected = ids.join('\n');
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the selection changes; the rest is read then.
  useEffect(() => {
    if (selected === mine.current) return;
    mine.current = null;
    const first = ids[0];
    if (first === undefined) return;
    const up: Id[] = [];
    for (let p = parents.get(first); p !== undefined; p = parents.get(p))
      up.push(p);
    if (up.some(p => closed.has(p)))
      setClosed(was => new Set([...was].filter(p => !up.includes(p))));
    setActive(first);
    want.current = first;
  }, [selected]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reveals a row asked for once the rows hold it.
  useEffect(() => {
    const wanted = want.current;
    if (wanted === null) return;
    const at = index.get(wanted);
    if (at === undefined) return;
    want.current = null;
    reveal(at);
  }, [index]);

  // What the rows' handlers read when they run, so the controls rows are
  // given change only with the words, the keys and the host's props.
  const now = useRef({ layers, rows, rowHeight });
  now.current = { layers, rows, rowHeight };

  const { rowClassName, renderRow } = props;
  const controls = useMemo<RowControls>(() => {
    /** Dragging a row among the rows beside it in the same list, with a
     *  line where it will land; letting go moves it there. */
    const drag = (e: PointerEvent<HTMLElement>, from: number) => {
      const el = tree.current;
      const row = now.current.rows[from];
      if (!el || !row) return;
      const startY = e.clientY;
      let target: number | null = null;
      dragged.current = false;
      const move = (m: globalThis.PointerEvent) => {
        if (!dragged.current && Math.abs(m.clientY - startY) < DRAG_SLOP)
          return;
        dragged.current = true;
        const { rows: list, rowHeight: tall } = now.current;
        const top = el.getBoundingClientRect().top;
        const at = Math.floor((m.clientY - top + el.scrollTop) / tall);
        const over = list[at];
        target =
          over &&
          at !== from &&
          over.parent === row.parent &&
          over.item.kind === row.item.kind
            ? at
            : null;
        setDrop(target === null ? null : { at: target, after: target > from });
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        setDrop(null);
        const over = target === null ? undefined : now.current.rows[target];
        if (over) now.current.layers.reorder(row.item.id, over.item.id);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    return {
      words,
      shortcuts: {
        hide: commands.shortcut('setHidden')?.aria,
        lock: commands.shortcut('setLocked')?.aria,
      },
      get layers() {
        return now.current.layers;
      },
      rowClassName,
      renderRow,
      select(key, extend) {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        setActive(key);
        now.current.layers.select(key, { toggle: extend });
        mine.current = store.getState().selection.join('\n');
      },
      toggle(key) {
        setClosed(was => {
          const next = new Set(was);
          if (!next.delete(key)) next.add(key);
          return next;
        });
      },
      rename(item, text) {
        setRenaming(null);
        tree.current?.focus();
        if (text === null || text === item.name) return;
        // The row shows the element's own name when it has one, else its
        // label: renaming changes what the row shows, so a label (or a
        // frame's title) is changed where the element has no name.
        if (item.ownName) now.current.layers.rename(item.id, text);
        else if (item.kind === 'group')
          store.run(renameGroup, { id: item.id, label: text });
        else store.run(relabel, { id: item.id, label: text });
      },
      startRename(key) {
        setActive(key);
        setRenaming(key);
      },
      press(e, at) {
        if (e.button === 0) drag(e, at);
      },
    };
  }, [words, commands, rowClassName, renderRow, store]);

  const at = active === null ? -1 : (index.get(active) ?? -1);
  const go = (i: number) => {
    const to = Math.max(0, Math.min(rows.length - 1, i));
    const row = rows[to];
    if (!row) return;
    setActive(row.item.id);
    reveal(to);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== tree.current) return;
    const row = rows[at];
    const group = row !== undefined && row.item.children.length > 0;
    const rtl = isRtl(tree.current);
    const key = e.key;
    // The keys that hide and lock the selection on the canvas act on the
    // row here, whatever the host bound them to.
    const bound = keymap.find(e);
    const command = bound && 'command' in bound ? bound.command : undefined;
    let handled = true;
    if ((key === 'ArrowUp' || key === 'ArrowDown') && e.altKey) {
      if (row) {
        layers.move(row.item.id, key === 'ArrowUp' ? 'up' : 'down');
        want.current = row.item.id;
      }
    } else if (key === 'ArrowDown') go(at + 1);
    else if (key === 'ArrowUp') go(at < 0 ? 0 : at - 1);
    else if (key === 'Home') go(0);
    else if (key === 'End') go(rows.length - 1);
    else if (key === (rtl ? 'ArrowLeft' : 'ArrowRight')) {
      if (row && group && !row.open) controls.toggle(row.item.id);
      else if (group) go(at + 1);
    } else if (key === (rtl ? 'ArrowRight' : 'ArrowLeft')) {
      if (row && group && row.open) controls.toggle(row.item.id);
      else if (row?.parent) go(index.get(row.parent) ?? at);
    } else if (key === 'Enter' || key === ' ') {
      if (row)
        controls.select(row.item.id, e.shiftKey || e.metaKey || e.ctrlKey);
    } else if (key === 'F2') {
      if (row) controls.startRename(row.item.id);
    } else if (command === 'setHidden' || command === 'setLocked') {
      if (row) commands.run(command, { ids: [row.item.id] });
    } else {
      const hit = typeahead(
        typed.current,
        e,
        at,
        rows.length,
        i => rows[i]?.item.name ?? ''
      );
      if (hit >= 0) go(hit);
      else handled = false;
    }
    if (handled) e.preventDefault();
  };

  const view = height || UNMEASURED;
  const first = Math.max(0, Math.floor(scroll / rowHeight) - OVERSCAN);
  const last = Math.min(
    rows.length,
    Math.ceil((scroll + view) / rowHeight) + OVERSCAN
  );
  const state: LayersPanelState = { empty: rows.length === 0 };
  const activeRow = at >= 0 ? rows[at] : undefined;
  // The rows in view, and the active row wherever it is, since the tree
  // names it.
  const shown: number[] = [];
  for (let i = first; i < last; i++) shown.push(i);
  if (activeRow && (at < first || at >= last)) shown.push(at);
  return (
    <div
      ref={tree}
      role='tree'
      aria-label={props.label ?? words.layers}
      aria-multiselectable='true'
      aria-activedescendant={
        activeRow && renaming === null ? rowId(activeRow.item.id) : undefined
      }
      tabIndex={0}
      className={classOf('drawsmith-ui-layers', props.className, state)}
      {...dataOf(state)}
      style={{ overflowY: 'auto', position: 'relative', ...props.style }}
      onKeyDown={onKeyDown}
      onFocus={e => {
        if (e.target === tree.current && active === null && rows.length > 0)
          go(ids[0] === undefined ? 0 : (index.get(ids[0]) ?? 0));
      }}
      onScroll={e => setScroll(e.currentTarget.scrollTop)}
    >
      <div
        role='presentation'
        style={{ position: 'relative', blockSize: rows.length * rowHeight }}
      >
        {shown
          .map(i => rows[i] as Row)
          .map((row, k) => (
            <LayerRow
              key={row.item.id}
              item={row.item}
              index={shown[k] as number}
              rowId={rowId(row.item.id)}
              depth={row.depth}
              size={row.size}
              pos={row.pos}
              height={rowHeight}
              open={row.open}
              active={row.item.id === active}
              renaming={row.item.id === renaming}
              controls={controls}
            />
          ))}
        {drop ? (
          <div
            className='drawsmith-ui-layers-drop'
            aria-hidden='true'
            style={{
              position: 'absolute',
              insetInline: 0,
              insetBlockStart: (drop.at + (drop.after ? 1 : 0)) * rowHeight - 1,
              blockSize: 2,
              background: 'var(--drawsmith-selection)',
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
