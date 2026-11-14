'use client';

import type { Id } from '@drawsmith/core';
import { relabel, renameGroup } from '@drawsmith/core/edit';
import {
  ariaKeys,
  type ElementListItem,
  type ElementListValue,
  type ElementMatch,
  formatKeys,
  type ShapeOption,
  type TextMatch,
  useAbilities,
  useDiagramStore,
  useEditorSession,
  useElementList,
  useFindElements,
  useKeyAction,
  useKeymap,
  useRunCommand,
  useSelection,
  useShapes,
  useViewport,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { composing } from '@/components/editor/fields';
import { FIND_ACTION, FindHostContext } from '@/components/editor/find';
import { type EditorLabels, useEditorLabels } from '@/components/editor/labels';
import { ShapePreview } from '@/components/editor/shape-preview';
import { ChevronIcon } from '@/components/icons/chevron';
import { EyeIcon } from '@/components/icons/eye';
import { EyeOffIcon } from '@/components/icons/eye-off';
import { FrameIcon } from '@/components/icons/frame';
import { LockIcon } from '@/components/icons/lock';
import { SearchIcon } from '@/components/icons/search';
import { UnlockIcon } from '@/components/icons/unlock';
import { cn } from '@/lib/utils';

/** Rows drawn beyond each end of the view, so a quick scroll shows no
 *  gap. */
const OVERSCAN = 8;
/** The height taken before the list is measured. */
const UNMEASURED = 480;
/** How far each level of the tree is set in, in pixels. */
const INDENT = 16;
/** How far a press moves before it is a drag. */
const DRAG_SLOP = 4;
/** How long typed letters are put together to find a row by name. */
const TYPEAHEAD_MS = 600;

/** One row as shown: an element, how deep it sits and where. */
interface Row {
  readonly item: ElementListItem;
  readonly depth: number;
  readonly parent: Id | null;
  /** How many rows share its parent, and its place among them. */
  readonly size: number;
  readonly pos: number;
  readonly open: boolean;
  /** Whether it shows members under it: a frame or group that holds any,
   *  while a find shows only matches, one that holds a match. */
  readonly branch: boolean;
}

/** The rows shown, front first, the group round every element, how many
 *  elements there are in all, and where the section of the top level's
 *  backdrops starts (they are drawn behind everything, so they come last),
 *  or -1 when there are none. With `keep`, only the rows it holds are
 *  shown, the rest still counted. */
function flatten(
  items: readonly ElementListItem[],
  closed: ReadonlySet<Id>,
  keep: ReadonlySet<Id> | null = null
): { rows: Row[]; parents: Map<Id, Id>; total: number; section: number } {
  const rows: Row[] = [];
  const parents = new Map<Id, Id>();
  let total = 0;
  const walk = (
    list: readonly ElementListItem[],
    depth: number,
    parent: Id | null,
    shown: boolean
  ) => {
    let n = list.length;
    if (keep) {
      n = 0;
      for (const item of list) if (keep.has(item.id)) n++;
    }
    let pos = 0;
    // The hook lists back to front; the list shows the front first.
    for (let i = list.length - 1; i >= 0; i--) {
      const item = list[i] as ElementListItem;
      total++;
      if (parent !== null) parents.set(item.id, parent);
      const kept = keep === null || keep.has(item.id);
      const open = !closed.has(item.id);
      if (kept) pos++;
      const branch =
        keep === null
          ? item.children.length > 0
          : item.children.some(c => keep.has(c.id));
      if (shown && kept)
        rows.push({ item, depth, parent, size: n, pos, open, branch });
      if (item.children.length > 0)
        walk(item.children, depth + 1, item.id, shown && kept && open);
    }
  };
  walk(items, 0, null, true);
  let section = rows.length;
  while (section > 0 && rows[section - 1]?.item.backdrop) section--;
  return {
    rows,
    parents,
    total,
    section: section < rows.length ? section : -1,
  };
}

/** Where row `i` is drawn, in rows from the top: one further down past the
 *  section's heading. */
function slotOf(i: number, section: number): number {
  return section >= 0 && i >= section ? i + 1 : i;
}

/** The row in slot `slot`, or `'heading'` for the section's heading. */
function rowAt(slot: number, section: number): number | 'heading' {
  if (section < 0 || slot < section) return slot;
  return slot === section ? 'heading' : slot - 1;
}

/** How a row stands, for `renderRow`. Each that holds is also on the row
 *  as a `data-*` attribute. */
export interface ElementRowState {
  /** Selected on the canvas. */
  readonly selected: boolean;
  /** The row the list's keys are on. */
  readonly active: boolean;
  /** For a frame or group: whether its members are shown under it. */
  readonly open: boolean;
  readonly hidden: boolean;
  readonly locked: boolean;
  /** Drawn behind the lines. */
  readonly backdrop: boolean;
  /** How far it is set in: 0 for an element at the top of the diagram. */
  readonly depth: number;
  /** While a find is typed: what it found in this element, or null for
   *  a row shown only because a match is inside it (`data-match` is
   *  present on a row it found something in). Always null with no
   *  find. */
  readonly match: ElementMatch | null;
}

/** What every row is given besides its element: one object for the
 *  list's life, so rows draw again only when what they show changes. */
interface RowControls {
  words: EditorLabels;
  rowClassName: string | undefined;
  renderRow:
    | ((item: ElementListItem, state: ElementRowState) => React.ReactNode)
    | undefined;
  shapes: ReadonlyMap<string, ShapeOption>;
  /** Whether a person may change the document here: false while the
   *  editor is read-only, when hiding, locking and moving rows are off. */
  editable: boolean;
  list(): ElementListValue;
  select(id: Id, extend: boolean): void;
  toggle(id: Id): void;
  rename(item: ElementListItem, text: string | null): void;
  startRename(id: Id): void;
  press(event: React.PointerEvent<HTMLElement>, index: number): void;
}

interface RowProps {
  item: ElementListItem;
  index: number;
  /** Where it is drawn, in rows from the top. */
  slot: number;
  /** The section heading's id, for a row in the section. */
  describedBy: string | undefined;
  rowId: string;
  depth: number;
  size: number;
  pos: number;
  height: number;
  open: boolean;
  branch: boolean;
  match: ElementMatch | null;
  active: boolean;
  renaming: boolean;
  controls: RowControls;
}

/** `useElementList` keeps a row that did not change as the same object, so a
 *  row compares its element by identity. */
function sameRow(a: RowProps, b: RowProps): boolean {
  return (
    a.item === b.item &&
    a.index === b.index &&
    a.slot === b.slot &&
    a.describedBy === b.describedBy &&
    a.depth === b.depth &&
    a.size === b.size &&
    a.pos === b.pos &&
    a.height === b.height &&
    a.open === b.open &&
    a.branch === b.branch &&
    a.match === b.match &&
    a.active === b.active &&
    a.renaming === b.renaming &&
    a.controls === b.controls
  );
}

/** The element's own small picture: a node's shape, drawn from the node
 *  it is; a line for an edge; a frame's glyph. */
function Picture({
  item,
  shapes,
}: {
  item: ElementListItem;
  shapes: ReadonlyMap<string, ShapeOption>;
}): React.JSX.Element {
  if (item.kind === 'node') {
    const shape = shapes.get(item.shape ?? 'rect');
    if (shape) return <ShapePreview shape={shape} size={16} />;
  }
  if (item.kind === 'group' && item.frame) return <FrameIcon size={16} />;
  // A group that is not drawn: a dashed outline round nothing.
  if (item.kind === 'group')
    return (
      <svg
        viewBox='0 0 16 16'
        width={16}
        height={16}
        aria-hidden='true'
        data-glyph='group'
        fill='none'
        stroke='currentColor'
        strokeWidth={1.4}
        strokeDasharray='2.2 1.8'
      >
        <rect x='2.5' y='3' width='11' height='10' />
      </svg>
    );
  return (
    <svg
      viewBox='0 0 16 16'
      width={16}
      height={16}
      aria-hidden='true'
      fill='none'
      stroke='currentColor'
      strokeWidth={1.4}
    >
      <path d='M2.5 13.5L10.5 5.5' />
      <path d='M13.5 2.5L8 4.2L11.8 8Z' fill='currentColor' />
    </svg>
  );
}

/** One row: where it sits in the tree, its picture, its name and the
 *  buttons that hide and lock it. */
const ElementRow = React.memo(function ElementRow(
  props: RowProps
): React.JSX.Element {
  const { item, controls: c } = props;
  const { words } = c;
  const group = props.branch;
  const state: ElementRowState = {
    selected: item.selected,
    active: props.active,
    open: group && props.open,
    hidden: item.hidden,
    locked: item.locked,
    backdrop: item.backdrop,
    depth: props.depth,
    match: props.match,
  };
  const toggle = (
    name: 'hidden' | 'locked',
    pressed: boolean,
    icon: React.ReactNode,
    act: () => void
  ) => (
    <button
      type='button'
      tabIndex={-1}
      data-slot='element-toggle'
      data-toggle={name}
      data-state={pressed ? 'on' : 'off'}
      aria-label={words[name]}
      aria-pressed={pressed}
      disabled={!c.editable}
      className={cn(
        'grid size-6 cursor-pointer place-items-center rounded-soft text-ink-soft outline-none',
        'hover:text-hand-ink aria-pressed:text-ink',
        'opacity-0 group-hover/row:opacity-100 group-data-[active]/row:opacity-100 aria-pressed:opacity-100'
      )}
      // The tree keeps focus, so its keys go on working.
      onMouseDown={e => e.preventDefault()}
      onPointerDown={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onClick={e => {
        e.stopPropagation();
        act();
      }}
    >
      {icon}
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
      aria-describedby={props.describedBy}
      data-slot='element-row'
      data-id={item.id}
      data-kind={item.kind}
      data-state={group ? (props.open ? 'open' : 'closed') : undefined}
      data-selected={item.selected ? '' : undefined}
      data-active={props.active ? '' : undefined}
      data-hidden={item.hidden ? '' : undefined}
      data-locked={item.locked ? '' : undefined}
      data-backdrop={item.backdrop ? '' : undefined}
      data-match={props.match ? '' : undefined}
      data-renaming={props.renaming ? '' : undefined}
      className={cn(
        'group/row absolute inset-x-1.5 flex cursor-default items-center gap-1.5 rounded-soft pe-1 select-none',
        'hover:bg-ground-sunk',
        'aria-selected:bg-hand-wash aria-selected:shadow-[inset_0_0_0_1px_var(--lw-hand)] aria-selected:hover:bg-hand-wash',
        // The row the keys are on, while the list has focus.
        'group-focus-visible/tree:data-[active]:outline-(length:--lw-stroke-hand) group-focus-visible/tree:data-[active]:outline-hand group-focus-visible/tree:data-[active]:outline-solid group-focus-visible/tree:data-[active]:-outline-offset-2',
        c.rowClassName
      )}
      style={{
        top: props.slot * props.height,
        height: props.height,
        paddingInlineStart: 6 + props.depth * INDENT,
      }}
      onPointerDown={e => c.press(e, props.index)}
      onClick={e => c.select(item.id, e.shiftKey || e.metaKey || e.ctrlKey)}
      onDoubleClick={() => c.startRename(item.id)}
    >
      <span
        aria-hidden='true'
        data-slot='element-disclosure'
        className='grid w-3.5 shrink-0 place-items-center text-ink-soft'
        onPointerDown={e => e.stopPropagation()}
        onClick={e => {
          e.stopPropagation();
          if (group) c.toggle(item.id);
        }}
      >
        {group ? (
          <ChevronIcon
            size={12}
            className={cn(
              'transition-transform duration-(--lw-duration-state) ease-calm motion-reduce:transition-none',
              props.open && 'rotate-90 rtl:-rotate-90'
            )}
          />
        ) : null}
      </span>
      <span
        aria-hidden='true'
        data-slot='element-picture'
        className='grid w-[18px] shrink-0 place-items-center text-ink-soft group-aria-selected/row:text-hand-ink'
      >
        <Picture item={item} shapes={c.shapes} />
      </span>
      {props.renaming ? (
        <RenameField item={item} controls={c} />
      ) : (
        <span
          data-slot='element-name'
          className={cn(
            'min-w-0 flex-1 truncate',
            group && 'font-semibold',
            item.hidden && 'text-ink-soft line-through decoration-rule-strong'
          )}
        >
          {c.renderRow?.(item, state) ??
            (props.match ? (
              <MatchedName name={item.name} match={props.match} />
            ) : (
              item.name
            ))}
        </span>
      )}
      {toggle(
        'hidden',
        item.hidden,
        item.hidden ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />,
        () => c.list().setHidden(item.id)
      )}
      {toggle(
        'locked',
        item.locked,
        item.locked ? <LockIcon size={16} /> : <UnlockIcon size={16} />,
        () => c.list().setLocked(item.id, !item.locked)
      )}
    </div>
  );
}, sameRow);

/** Words with the part a find matched marked. */
function Marked({ found }: { found: TextMatch }): React.JSX.Element {
  const { text, start, end } = found;
  return (
    <>
      {text.slice(0, start)}
      <mark
        data-slot='element-match'
        className='rounded-[1px] bg-hand-wash text-hand-ink shadow-[0_1px_0_var(--lw-hand)]'
      >
        {text.slice(start, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}

/** A row's name with what a find matched marked: in the name itself when
 *  the name is what matched, else the name followed by the words that
 *  did (a label under an own name, a row of a class box). */
function MatchedName({
  name,
  match,
}: {
  name: string;
  match: ElementMatch;
}): React.JSX.Element {
  const own = match.found.find(f => f.text === name);
  if (own) return <Marked found={own} />;
  const other = match.found[0] as TextMatch;
  return (
    <>
      {name}{' '}
      <span data-slot='element-match-text' className='text-ink-soft'>
        <Marked found={other} />
      </span>
    </>
  );
}

/** The name typed in place: Enter or leaving it renames, Escape leaves
 *  the name as it was. */
function RenameField({
  item,
  controls,
}: {
  item: ElementListItem;
  controls: RowControls;
}): React.JSX.Element {
  const done = React.useRef(false);
  const finish = (text: string | null) => {
    if (done.current) return;
    done.current = true;
    controls.rename(item, text);
  };
  return (
    <input
      data-slot='rename'
      aria-label={controls.words.rename(item.name)}
      defaultValue={item.name}
      dir='auto'
      // biome-ignore lint/a11y/noAutofocus: the field opens because the person asked to rename
      autoFocus
      className='h-6 min-w-0 flex-1 rounded-soft border border-hand bg-ground-raised px-1.5 text-ui text-ink shadow-[0_0_0_1px_var(--lw-hand)] outline-none'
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

/** What `ElementList` takes. */
export interface ElementListProps
  extends Omit<React.ComponentProps<'section'>, 'children'> {
  /** Every row's height in pixels; every row is this tall. Default 30, or
   *  44 on a touch screen. */
  rowHeight?: number;
  /** Classes for every row, after its own: read its state from its
   *  `data-*` attributes (`data-[selected]:`, `data-[state=open]:`). */
  rowClassName?: string;
  /** What a row shows as its name, in place of the element's name; the
   *  picture, the disclosure and the hide and lock buttons stay. Called
   *  only when the row or its state changes; a new function draws every
   *  row again, so keep it stable. */
  renderRow?: (
    item: ElementListItem,
    state: ElementRowState
  ) => React.ReactNode;
}

function defaultRowHeight(): number {
  return typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches
    ? 44
    : 30;
}

/**
 * The element list, for the lists column: every element of the diagram as
 * a WAI-ARIA tree, front first, frames and groups holding their members
 * and opening and closing. Each row shows the element's own small
 * picture, its name, and buttons that hide and lock it. A click selects
 * (Shift, Cmd or Ctrl adds or takes out) and the canvas's selection shows
 * here, scrolled into view. A double click or F2 renames in place; Alt
 * with Up or Down, or a drag among its neighbours, moves a row in paint
 * order. It is one tab stop: Up and Down move, Home and End go to the
 * ends, typing finds a row by name, Right opens and Left closes (mirrored
 * right to left), Enter or Space selects, and the editor's keys for
 * hiding and locking act on the row. Backdrops at the top of the diagram
 * are listed last, under a heading of their own ("Behind lines"), shown
 * only when there is one; a node row dragged onto that heading or among
 * the backdrops of its list is sent behind the lines, and a backdrop
 * dragged among the other nodes of its list is brought in front, each as
 * one undo step. Only the rows in view are in the page, so thousands of
 * elements stay smooth. A find field at its head narrows the tree to the
 * elements whose words hold what is typed (`useFindElements`, with case,
 * accents and the ways of writing Arabic letters ignored), keeping the
 * groups round each so the tree still reads, marking what matched, and
 * saying how many in a status region; Enter and Shift+Enter select the
 * next and previous match and bring it into view on the canvas, focus
 * staying in the field; Down goes into the tree; Escape empties it and
 * gives focus back to where it was. Inside an `EditorShell` the field is
 * what Mod+F (the `find` host action) reaches from anywhere in the
 * shell; alone, from the canvas.
 */
export function ElementList({
  rowHeight: given,
  rowClassName,
  renderRow,
  className,
  ...props
}: ElementListProps): React.JSX.Element {
  const words = useEditorLabels();
  const list = useElementList();
  const can = useAbilities();
  // Renaming changes a name or a label, which is text.
  const renames = can.editText;
  const { ids } = useSelection();
  const store = useDiagramStore();
  const { keymap, platform } = useKeymap();
  const findBound = keymap.actionShortcut(FIND_ACTION);
  const findKeys = findBound
    ? {
        label: formatKeys(findBound, { platform }),
        aria: ariaKeys(findBound, { platform }),
      }
    : undefined;
  const commands = useRunCommand();
  const dir = Direction.useDirection();
  const all = useShapes();
  const shapes = React.useMemo(
    () => new Map(all.map(s => [s.name as string, s])),
    [all]
  );
  const [closed, setClosed] = React.useState<ReadonlySet<Id>>(() => new Set());
  const [active, setActive] = React.useState<Id | null>(null);
  const [renaming, setRenaming] = React.useState<Id | null>(null);
  const [scroll, setScroll] = React.useState(0);
  const [height, setHeight] = React.useState(0);
  const [drop, setDrop] = React.useState<{ at: number; after: boolean } | null>(
    null
  );
  const [coarse] = React.useState(defaultRowHeight);
  const rowHeight = given ?? coarse;
  const tree = React.useRef<HTMLDivElement>(null);
  const typed = React.useRef({ text: '', at: 0 });
  const mine = React.useRef<string | null>(null);
  const want = React.useRef<Id | null>(null);
  const dragged = React.useRef(false);
  const id = React.useId();
  const headingId = `${id}-heading`;
  const treeId = `${id}-tree`;
  const rowId = (key: Id) => `${id}-${encodeURIComponent(key)}`;

  // Finding by words: the field, what was typed, and the match the last
  // Enter stepped to. Groups shut while finding are kept apart from those
  // shut before, and opened again when the find changes.
  const findHost = React.useContext(FindHostContext);
  const session = useEditorSession();
  const viewport = useViewport();
  const field = React.useRef<HTMLInputElement>(null);
  const back = React.useRef<Element | null>(null);
  const [query, setQuery] = React.useState('');
  const [step, setStep] = React.useState({ query: '', at: -1 });
  const [findClosed, setFindClosed] = React.useState<ReadonlySet<Id>>(
    () => new Set()
  );
  const matches = useFindElements(query);
  const finding = query.trim() !== '';
  const stepAt = step.query === query ? step.at : -1;
  const matchOf = React.useMemo(
    () => new Map(matches.map(m => [m.id, m])),
    [matches]
  );
  const above = React.useMemo(() => {
    const up = new Map<Id, Id>();
    const walk = (list: readonly ElementListItem[], parent: Id | null) => {
      for (const item of list) {
        if (parent !== null) up.set(item.id, parent);
        walk(item.children, item.id);
      }
    };
    walk(list.items, null);
    return up;
  }, [list.items]);
  // The matches, and the groups round them so the tree still reads.
  const keep = React.useMemo(() => {
    if (!finding) return null;
    const out = new Set<Id>();
    for (const m of matches)
      for (let at: Id | undefined = m.id; at !== undefined; at = above.get(at))
        out.add(at);
    return out;
  }, [finding, matches, above]);
  const focusField = React.useCallback(() => {
    const el = field.current;
    if (!el) return false;
    el.focus();
    el.select();
    return true;
  }, []);
  React.useEffect(
    () => findHost?.offer({ focus: focusField }),
    [findHost, focusField]
  );
  // Outside a shell, the list takes Mod+F from the canvas itself.
  useKeyAction(FIND_ACTION, () => (findHost ? false : focusField()));

  // A new find shows its first matches from the top: the list may have
  // been scrolled far down a tree the find has made short.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the query changes
  React.useLayoutEffect(() => {
    const el = tree.current;
    if (el && el.scrollTop !== 0) el.scrollTop = 0;
    setScroll(0);
  }, [query]);

  const { rows, parents, total, section } = React.useMemo(
    () => flatten(list.items, keep ? findClosed : closed, keep),
    [list.items, closed, findClosed, keep]
  );
  const index = React.useMemo(
    () => new Map(rows.map((r, i) => [r.item.id, i])),
    [rows]
  );

  React.useLayoutEffect(() => {
    const el = tree.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight);
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  /** Scrolls the list so row `i` is in view, without moving focus. */
  const reveal = (i: number) => {
    const el = tree.current;
    if (!el || i < 0) return;
    const top = slotOf(i, section) * rowHeight;
    const view = el.clientHeight || UNMEASURED;
    let next = el.scrollTop;
    if (top < next) next = top;
    else if (top + rowHeight > next + view) next = top + rowHeight - view;
    if (next !== el.scrollTop) el.scrollTop = next;
    setScroll(next);
  };

  // A selection made elsewhere (on the canvas, by a host): open the
  // groups round it and bring its first row into view.
  const selected = ids.join('\n');
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the selection changes; the rest is read then.
  React.useEffect(() => {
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
  React.useEffect(() => {
    const wanted = want.current;
    if (wanted === null) return;
    const at = index.get(wanted);
    if (at === undefined) return;
    want.current = null;
    reveal(at);
  }, [index]);

  // What the rows' handlers read when they run, so the controls given to
  // rows change only with the words and the shapes.
  const now = React.useRef({ list, rows, rowHeight, section, finding });
  now.current = { list, rows, rowHeight, section, finding };

  const controls = React.useMemo<RowControls>(() => {
    /** Dragging a row among the rows beside it in the same list, with a
     *  line where it will land; letting go moves it there. A node dragged
     *  onto the backdrops of its list, or onto the heading of the section
     *  behind the lines, is sent behind them, and a backdrop dragged onto
     *  the other nodes of its list is brought in front, each as one step. */
    const drag = (e: React.PointerEvent<HTMLElement>, from: number) => {
      const el = tree.current;
      const row = now.current.rows[from];
      if (!el || !row) return;
      const startY = e.clientY;
      /** The row it lands on, and whether it changes sides of the lines
       *  rather than its place. */
      let target: { at: number; flip: boolean } | null = null;
      dragged.current = false;
      const move = (m: PointerEvent) => {
        if (!dragged.current && Math.abs(m.clientY - startY) < DRAG_SLOP)
          return;
        dragged.current = true;
        const { rows: list, rowHeight: tall, section: start } = now.current;
        const top = el.getBoundingClientRect().top;
        const slot = Math.floor((m.clientY - top + el.scrollTop) / tall);
        const at = rowAt(slot, start);
        const node = row.item.kind === 'node';
        if (at === 'heading')
          target =
            node && row.parent === null && !row.item.backdrop
              ? { at: start, flip: true }
              : null;
        else {
          const over = list[at];
          target =
            over &&
            at !== from &&
            over.parent === row.parent &&
            over.item.kind === row.item.kind
              ? { at, flip: node && over.item.backdrop !== row.item.backdrop }
              : null;
        }
        setDrop(
          target === null
            ? null
            : {
                at: slotOf(target.at, start),
                after: !target.flip && target.at > from,
              }
        );
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        setDrop(null);
        const t = target;
        const over = t === null ? undefined : now.current.rows[t.at];
        if (t?.flip)
          now.current.list.setBackdrop(row.item.id, !row.item.backdrop);
        else if (over) now.current.list.reorder(row.item.id, over.item.id);
        if (t) want.current = row.item.id;
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    return {
      words,
      rowClassName,
      renderRow,
      shapes,
      editable: !can.readOnly,
      list: () => now.current.list,
      select(key, extend) {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        setActive(key);
        now.current.list.select(key, { toggle: extend });
        mine.current = store.getState().selection.join('\n');
      },
      toggle(key) {
        (now.current.finding ? setFindClosed : setClosed)(was => {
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
        // frame's title) is changed where the element has no name. A
        // group that is not drawn has no title to draw, so it is named.
        if (item.ownName || (item.kind === 'group' && !item.frame))
          now.current.list.rename(item.id, text);
        else if (item.kind === 'group')
          store.run(renameGroup, { id: item.id, label: text });
        else store.run(relabel, { id: item.id, label: text });
      },
      startRename(key) {
        setActive(key);
        if (renames) setRenaming(key);
      },
      press(e, at) {
        if (e.button === 0 && !can.readOnly) drag(e, at);
      },
    };
  }, [words, shapes, store, rowClassName, renderRow, can, renames]);

  const at = active === null ? -1 : (index.get(active) ?? -1);
  const go = (i: number) => {
    const to = Math.max(0, Math.min(rows.length - 1, i));
    const row = rows[to];
    if (!row) return;
    setActive(row.item.id);
    reveal(to);
  };

  /** The next row from `at` whose name starts with what has been typed. */
  const find = (key: string): number => {
    const t = typed.current;
    const stamp = performance.now();
    t.text = stamp - t.at > TYPEAHEAD_MS ? key : t.text + key;
    t.at = stamp;
    const want = t.text.toLocaleLowerCase();
    const from = t.text.length === 1 ? at + 1 : Math.max(at, 0);
    for (let k = 0; k < rows.length; k++) {
      const i = (from + k) % rows.length;
      if (rows[i]?.item.name.toLocaleLowerCase().startsWith(want)) return i;
    }
    return -1;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== tree.current) return;
    const row = rows[at];
    const group = row !== undefined && row.item.children.length > 0;
    const rtl = dir === 'rtl';
    const key = e.key;
    // The keys that hide and lock the selection on the canvas act on the
    // row here, whatever the host bound them to.
    const bound = keymap.find(e.nativeEvent);
    const command = bound && 'command' in bound ? bound.command : undefined;
    let handled = true;
    if ((key === 'ArrowUp' || key === 'ArrowDown') && e.altKey) {
      if (row && !can.readOnly) {
        list.reorderByOne(row.item.id, key === 'ArrowUp' ? 'up' : 'down');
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
      if (row && !composing(e.nativeEvent))
        controls.select(row.item.id, e.shiftKey || e.metaKey || e.ctrlKey);
    } else if (key === 'F2') {
      if (row) controls.startRename(row.item.id);
    } else if (command === 'setHidden' || command === 'setLocked') {
      if (row) commands.run(command, { ids: [row.item.id] });
    } else if (
      key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      key !== ' '
    ) {
      const hit = find(key);
      if (hit >= 0) go(hit);
    } else handled = false;
    if (handled) e.preventDefault();
  };

  /** Selects the match `by` places on from the last one stepped to, and
   *  brings it into view in the list and on the canvas; focus stays in
   *  the field. */
  const stepBy = (by: 1 | -1) => {
    const n = matches.length;
    if (n === 0) return;
    const at = stepAt < 0 ? (by > 0 ? 0 : n - 1) : (stepAt + by + n) % n;
    const match = matches[at] as ElementMatch;
    setStep({ query, at });
    // Open what holds it, if it was shut while finding.
    const up: Id[] = [];
    for (let p = above.get(match.id); p !== undefined; p = above.get(p))
      up.push(p);
    if (up.some(p => findClosed.has(p)))
      setFindClosed(was => new Set([...was].filter(p => !up.includes(p))));
    setActive(match.id);
    want.current = match.id;
    list.select(match.id);
    mine.current = store.getState().selection.join('\n');
    viewport.reveal([match.id]);
  };

  /** Ends a find: the field emptied and focus given back to where it was
   *  before the field had it. */
  const endFind = () => {
    setQuery('');
    setFindClosed(new Set());
    const to = back.current;
    back.current = null;
    findHost?.ended();
    if (to instanceof HTMLElement && to.isConnected) to.focus();
    else session?.focus();
  };

  const onFindKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !composing(e.nativeEvent)) {
      e.preventDefault();
      stepBy(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      endFind();
    } else if (e.key === 'ArrowDown' && rows.length > 0) {
      // Down into what was found.
      e.preventDefault();
      tree.current?.focus();
      if (at < 0) go(0);
    }
  };

  const view = height || UNMEASURED;
  const slots = rows.length + (section >= 0 ? 1 : 0);
  const firstSlot = Math.max(0, Math.floor(scroll / rowHeight) - OVERSCAN);
  const lastSlot = Math.min(
    slots,
    Math.ceil((scroll + view) / rowHeight) + OVERSCAN
  );
  const first = section >= 0 && firstSlot > section ? firstSlot - 1 : firstSlot;
  const last = section >= 0 && lastSlot > section ? lastSlot - 1 : lastSlot;
  const sectionId = `${id}-behind`;
  const stepped = stepAt >= 0 ? matches[stepAt] : undefined;
  const steppedRow = stepped ? rows[index.get(stepped.id) ?? -1] : undefined;
  const activeRow = at >= 0 ? rows[at] : undefined;
  // The rows in view, and the active row wherever it is, since the tree
  // names it.
  const shown: number[] = [];
  for (let i = first; i < last; i++) shown.push(i);
  if (activeRow && (at < first || at >= last)) shown.push(at);
  return (
    <section
      data-slot='element-list'
      aria-labelledby={headingId}
      className={cn('flex min-h-0 flex-col', className)}
      {...props}
    >
      <h2
        id={headingId}
        className='flex shrink-0 items-center justify-between px-3.5 pt-2.5 pb-1.5 text-meta font-[650] text-ink'
      >
        {words.elements}
        <span data-slot='element-count' className='font-medium text-ink-soft'>
          {words.count(total)}
        </span>
      </h2>
      {total > 0 ? (
        <div className='shrink-0 px-2 pb-1.5'>
          {/* The field draws its own frame, so focus shows on it; the
              glyph and the count sit inside it. */}
          <div className='relative flex h-7 items-center text-ink-soft'>
            <SearchIcon
              size={16}
              className='pointer-events-none absolute start-2'
            />
            <input
              ref={field}
              type='search'
              data-slot='element-search'
              aria-label={words.find}
              aria-controls={treeId}
              aria-keyshortcuts={findKeys?.aria}
              placeholder={words.findPlaceholder}
              autoComplete='off'
              spellCheck={false}
              dir='auto'
              enterKeyHint='search'
              className={cn(
                'size-full min-w-0 appearance-none rounded-soft border border-rule-strong bg-ground-raised ps-7',
                // Room for the count or the key at the end.
                finding ? 'pe-20' : 'pe-12',
                'text-ui font-medium text-ink placeholder:font-normal placeholder:text-ink-soft [&::-webkit-search-cancel-button]:hidden',
                'transition-[border-color,box-shadow] duration-(--lw-duration-state) ease-calm hover:border-ink-soft',
                'outline-none focus:border-hand focus:shadow-[0_0_0_1px_var(--lw-hand)]'
              )}
              value={query}
              onChange={e => setQuery(e.currentTarget.value)}
              onFocus={e => {
                const from = e.relatedTarget;
                if (from && !e.currentTarget.contains(from))
                  back.current = from;
              }}
              onKeyDown={onFindKeyDown}
            />
            {finding ? (
              <span
                data-slot='element-search-count'
                aria-hidden='true'
                className='pointer-events-none absolute end-2 text-meta tabular-nums'
              >
                {stepAt >= 0
                  ? words.foundAt(stepAt + 1, matches.length)
                  : words.count(matches.length)}
              </span>
            ) : findKeys ? (
              <span
                aria-hidden='true'
                className='pointer-events-none absolute end-2 text-meta'
              >
                {findKeys.label}
              </span>
            ) : null}
          </div>
          <span role='status' className='sr-only'>
            {!finding
              ? ''
              : steppedRow
                ? `${words.foundAt(stepAt + 1, matches.length)}: ${steppedRow.item.name}`
                : words.found(matches.length)}
          </span>
        </div>
      ) : null}
      {rows.length === 0 && finding ? (
        <p
          data-slot='element-no-match'
          className='px-3.5 pb-3 text-meta text-ink-soft'
        >
          {words.foundNothing(query.trim())}
        </p>
      ) : rows.length === 0 ? (
        <p
          data-slot='element-empty'
          className='px-3.5 pb-3 text-meta text-ink-soft'
        >
          {words.noElements}
        </p>
      ) : null}
      <div
        ref={tree}
        id={treeId}
        data-slot='element-tree'
        role='tree'
        aria-labelledby={headingId}
        aria-multiselectable='true'
        aria-activedescendant={
          activeRow && renaming === null ? rowId(activeRow.item.id) : undefined
        }
        tabIndex={rows.length === 0 ? -1 : 0}
        hidden={rows.length === 0}
        className='group/tree relative min-h-0 flex-1 overflow-y-auto pb-2 text-ui text-ink outline-none focus-visible:focus-ring-inset'
        onKeyDown={onKeyDown}
        onFocus={e => {
          if (e.target === tree.current && active === null && rows.length > 0)
            go(ids[0] === undefined ? 0 : (index.get(ids[0]) ?? 0));
        }}
        onScroll={e => setScroll(e.currentTarget.scrollTop)}
      >
        <div
          role='presentation'
          className='relative'
          style={{ height: slots * rowHeight }}
        >
          {section >= 0 ? (
            <div
              id={sectionId}
              data-slot='element-section'
              aria-hidden='true'
              className='absolute inset-x-1.5 flex items-end border-t border-rule px-2 pb-1 text-meta font-[650] text-ink-soft'
              style={{ top: section * rowHeight, height: rowHeight }}
            >
              {words.behindLines}
            </div>
          ) : null}
          {shown
            .map(i => rows[i] as Row)
            .map((row, k) => (
              <ElementRow
                key={row.item.id}
                item={row.item}
                index={shown[k] as number}
                slot={slotOf(shown[k] as number, section)}
                describedBy={
                  section >= 0 && (shown[k] as number) >= section
                    ? sectionId
                    : undefined
                }
                rowId={rowId(row.item.id)}
                depth={row.depth}
                size={row.size}
                pos={row.pos}
                height={rowHeight}
                open={row.open}
                branch={row.branch}
                match={keep ? (matchOf.get(row.item.id) ?? null) : null}
                active={row.item.id === active}
                renaming={row.item.id === renaming}
                controls={controls}
              />
            ))}
          {drop ? (
            <div
              data-slot='drop-line'
              aria-hidden='true'
              className='absolute inset-x-1.5 h-0.5 bg-hand'
              style={{
                top: (drop.at + (drop.after ? 1 : 0)) * rowHeight - 1,
              }}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
