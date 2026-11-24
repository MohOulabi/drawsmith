'use client';

// The icon picker: a search field, the icon sets apart as choices, a grid
// of the icons drawn from their glyphs, and a place to bring an icon of
// one's own, as SVG code, an SVG file or a name from a set.

import { type DocIcon, LIMITS } from '@drawsmith/core';
import type { DocIconContent } from '@drawsmith/core/edit';
import type { IconGlyph } from '@drawsmith/core/svg';
import {
  type IconChoices,
  type IconsValue,
  MIXED,
  useDiagramStore,
  useIcons,
} from '@drawsmith/react/edit';
import { Direction, RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import * as React from 'react';
import {
  composing,
  FIELD,
  FIELD_LABEL,
  useRead,
} from '@/components/editor/fields';
import { useEditorLabels } from '@/components/editor/labels';
import { SearchIcon } from '@/components/icons/search';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** What a node's `icon` starts with when the document carries the icon. */
const DOC_PREFIX = 'doc:';

/** Icons in one row of the grid. */
const COLUMNS = 7;
/** The side of one cell, in pixels. */
const CELL = 36;
/** Rows in sight at once. */
const ROWS_SHOWN = 5;
/** Rows drawn above and below those in sight, so a scroll shows icons at
 *  once. */
const ROWS_SPARE = 2;

/** The most path data one icon kept in a document may hold, in
 *  characters: far more than an icon or a logo needs, and little enough
 *  that a document with many stays small. */
export const MAX_ICON_DATA = 65_536;

/** The largest SVG file read, in bytes: the reader's own limit. */
const MAX_FILE = 1_048_576;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;

/** Text as it is matched: accents and case ignored. */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/** What `IconPicture` takes. */
export interface IconPictureProps {
  /** The glyph to draw. Absent: an empty square of the same size. */
  glyph: IconGlyph | undefined;
  /** Its side in pixels. Default 20. */
  size?: number;
  /** `keep` draws each path in the colour it carries. Default: every
   *  path in the text colour around it. */
  colors?: 'keep' | undefined;
  className?: string;
}

/** An icon drawn from its glyph, as the canvas draws it: filled or
 *  stroked paths in a view box. */
export function IconPicture({
  glyph,
  size = 20,
  colors,
  className,
}: IconPictureProps): React.JSX.Element {
  const box = glyph?.viewBox ?? [0, 0, 24, 24];
  const side = Math.max(box[2], box[3]);
  return (
    <svg
      data-slot='icon-picture'
      viewBox={box.join(' ')}
      width={size}
      height={size}
      aria-hidden='true'
      className={cn('shrink-0', className)}
    >
      {glyph?.paths.map((p, i) => {
        const paint =
          colors === 'keep' && p.color && HEX.test(p.color)
            ? p.color
            : 'currentColor';
        return p.paint === 'stroke' ? (
          <path
            // biome-ignore lint/suspicious/noArrayIndexKey: a glyph's paths never change order
            key={i}
            d={p.d}
            fill='none'
            stroke={paint}
            strokeWidth={p.strokeWidth ?? side / 12}
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        ) : (
          <path
            // biome-ignore lint/suspicious/noArrayIndexKey: a glyph's paths never change order
            key={i}
            d={p.d}
            fill={paint}
            fillRule={p.fillRule}
          />
        );
      })}
    </svg>
  );
}

/** What `IconGrid` takes. */
export interface IconGridProps {
  /** The grid's own id in the page, for a field that controls it. */
  id?: string;
  /** The grid's name, read out. */
  label: string;
  /** The icons, in order. */
  names: readonly string[];
  /** The glyph of a name, asked only for icons in sight. */
  glyph(name: string): IconGlyph | undefined;
  /** The icon in use, marked in the grid. */
  current?: string | undefined;
  /** What each icon is called, read out and shown as its tooltip.
   *  Absent: its name. */
  nameOf?(name: string): string;
  /** Draws each path in the colour it carries, for the names it says
   *  yes to. */
  keepsColours?(name: string): boolean;
  /** Called with the icon chosen. */
  onChoose(name: string): void;
  /** Called with the icon the keys or the pointer are on, or null. */
  onActive?(name: string | null): void;
  /** Called with a character typed over the grid, which belongs to a
   *  search field. */
  onType?(text: string): void;
  /** How many rows are in sight at once. Default 5. */
  rowsShown?: number;
  className?: string;
}

/**
 * A grid of icons, each drawn from its glyph. Only the rows in sight are
 * in the page, so it stays quick with thousands of icons. It is one tab
 * stop: the arrow keys move through it (mirrored in a right-to-left page),
 * Home and End go to the ends of a row, with Control or Command to the
 * first and last icon, Page Up and Page Down move by what is in sight, and
 * Enter or Space chooses.
 */
export function IconGrid({
  id: given,
  label,
  names,
  glyph,
  current,
  nameOf = name => name,
  keepsColours,
  onChoose,
  onActive,
  onType,
  rowsShown: shown = ROWS_SHOWN,
  className,
}: IconGridProps): React.JSX.Element {
  const made = React.useId();
  const id = given ?? made;
  const rtl = Direction.useDirection() === 'rtl';
  const box = React.useRef<HTMLDivElement>(null);
  const [top, setTop] = React.useState(0);
  const [focused, setFocused] = React.useState(false);
  const [active, setActive] = React.useState(() =>
    Math.max(names.indexOf(current ?? ''), 0)
  );
  const rows = Math.ceil(names.length / COLUMNS);
  const here = Math.min(active, Math.max(names.length - 1, 0));

  // Another list starts from its chosen icon, scrolled into sight, or
  // from its first.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new list moves the keys
  React.useLayoutEffect(() => {
    const chosen = names.indexOf(current ?? '');
    setActive(Math.max(chosen, 0));
    if (box.current) box.current.scrollTop = 0;
    setTop(0);
    if (chosen >= 0) show(chosen);
  }, [names]);

  /** Scrolls so that the row of icon `index` is in sight. */
  function show(index: number): void {
    const el = box.current;
    if (!el) return;
    const y = Math.floor(index / COLUMNS) * CELL;
    const height = shown * CELL;
    let next = el.scrollTop;
    if (y < next) next = y;
    else if (y + CELL > next + height) next = y + CELL - height;
    if (next !== el.scrollTop) {
      el.scrollTop = next;
      setTop(next);
    }
  }

  function move(to: number): void {
    const next = Math.max(0, Math.min(names.length - 1, to));
    setActive(next);
    show(next);
    onActive?.(names[next] ?? null);
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (names.length === 0) return;
    const ahead = rtl ? -1 : 1;
    const whole = event.ctrlKey || event.metaKey;
    const start = here - (here % COLUMNS);
    let to: number | undefined;
    if (event.key === 'ArrowRight') to = here + ahead;
    else if (event.key === 'ArrowLeft') to = here - ahead;
    else if (event.key === 'ArrowDown')
      to = here + COLUMNS < names.length ? here + COLUMNS : here;
    else if (event.key === 'ArrowUp')
      to = here - COLUMNS >= 0 ? here - COLUMNS : here;
    else if (event.key === 'Home') to = whole ? 0 : start;
    else if (event.key === 'End')
      to = whole ? names.length - 1 : start + COLUMNS - 1;
    else if (event.key === 'PageDown') to = here + COLUMNS * shown;
    else if (event.key === 'PageUp') to = here - COLUMNS * shown;
    else if (event.key === 'Enter' || event.key === ' ') {
      if (composing(event.nativeEvent)) return;
      event.preventDefault();
      const name = names[here];
      if (name !== undefined) onChoose(name);
      return;
    } else if (
      onType &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      // A letter typed over the grid is a search.
      event.preventDefault();
      onType(event.key);
      return;
    }
    if (to === undefined) return;
    event.preventDefault();
    move(to);
  };

  const first = Math.max(0, Math.floor(top / CELL) - ROWS_SPARE);
  const last = Math.min(rows, Math.ceil(top / CELL) + shown + ROWS_SPARE);
  const drawn: number[] = [];
  for (let row = first; row < last; row++) drawn.push(row);
  // The icon the keys are on is in the page even when scrolled away, so
  // a screen reader can always be told of it.
  const hereRow = Math.floor(here / COLUMNS);
  if (names.length > 0 && !drawn.includes(hereRow)) drawn.push(hereRow);
  const optionId = (index: number) => `${id}-${index}`;

  return (
    <div
      ref={box}
      id={id}
      role='listbox'
      tabIndex={0}
      data-slot='icon-grid'
      aria-label={label}
      aria-activedescendant={names.length > 0 ? optionId(here) : undefined}
      className={cn(
        'relative overflow-y-auto overscroll-contain rounded-soft border border-rule bg-ground-raised outline-none focus-visible:focus-ring',
        className
      )}
      style={{ height: shown * CELL + 2 }}
      onScroll={event => setTop(event.currentTarget.scrollTop)}
      onKeyDown={onKeyDown}
      onFocus={() => {
        setFocused(true);
        onActive?.(names[here] ?? null);
      }}
      onBlur={() => {
        setFocused(false);
        onActive?.(null);
      }}
    >
      <div
        role='presentation'
        className='relative'
        style={{ height: rows * CELL }}
      >
        {drawn.map(row => (
          <div
            key={row}
            role='presentation'
            className='absolute inset-x-0 grid'
            style={{
              top: row * CELL,
              height: CELL,
              gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))`,
            }}
          >
            {names
              .slice(row * COLUMNS, row * COLUMNS + COLUMNS)
              .map((name, column) => {
                const index = row * COLUMNS + column;
                const chosen = name === current;
                return (
                  // biome-ignore lint/a11y/useFocusableInteractive: the grid keeps focus and names this option with aria-activedescendant
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the grid's keys choose options
                  <div
                    key={name}
                    id={optionId(index)}
                    role='option'
                    aria-selected={chosen}
                    aria-label={nameOf(name)}
                    aria-setsize={names.length}
                    aria-posinset={index + 1}
                    title={nameOf(name)}
                    data-slot='icon-option'
                    data-icon={name}
                    data-active={focused && index === here ? '' : undefined}
                    className={cn(
                      'grid cursor-pointer place-items-center rounded-soft text-ink',
                      'hover:bg-hand-wash hover:text-hand-ink',
                      'data-[active]:outline-(length:--lw-stroke-hand) data-[active]:-outline-offset-2 data-[active]:outline-hand data-[active]:outline-solid',
                      'aria-selected:bg-ink aria-selected:text-ground aria-selected:hover:bg-ink aria-selected:hover:text-ground'
                    )}
                    // A finger rests on nothing, so only a mouse or a pen
                    // names the icon it is over.
                    onPointerEnter={event => {
                      if (event.pointerType !== 'touch') onActive?.(name);
                    }}
                    onPointerLeave={() => onActive?.(null)}
                    // A press moves the keys to the icon before the grid
                    // takes focus, so focus names this icon and not the
                    // one the keys were on.
                    onPointerDown={() => setActive(index)}
                    onClick={() => {
                      setActive(index);
                      onChoose(name);
                    }}
                  >
                    <IconPicture
                      glyph={glyph(name)}
                      colors={keepsColours?.(name) ? 'keep' : undefined}
                    />
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** One of the picker's choices: an icon set, or icons of one's own. */
interface Choice {
  readonly key: string;
  readonly label: string;
  readonly names: readonly string[];
}

/** The sets that offer icons, as choices, with a name for each. */
function setChoices(
  sets: readonly IconChoices[],
  unnamed: (n: number) => string
): Choice[] {
  const out: Choice[] = [];
  let nameless = 0;
  sets.forEach((set, i) => {
    if (set.names.length === 0) return;
    out.push({
      key: `set-${i}`,
      label: set.label ?? unnamed(++nameless),
      names: set.names,
    });
  });
  return out;
}

const CUSTOM = 'custom';

/** What the Custom part worked out from what was given. */
type Read =
  | { kind: 'empty' }
  | { kind: 'reading' }
  | { kind: 'svg'; glyph: IconGlyph }
  | { kind: 'name'; name: string; glyph: IconGlyph }
  | { kind: 'refused'; message: string };

/** The path data a glyph holds, in characters. */
function dataOf(glyph: IconGlyph): number {
  return glyph.paths.reduce((sum, p) => sum + p.d.length, 0);
}

/** A glyph as a document keeps it. */
function contentOf(glyph: IconGlyph, keep: boolean): DocIconContent {
  return {
    viewBox: [...glyph.viewBox] as DocIconContent['viewBox'],
    paths: glyph.paths.map(p => ({ ...p })),
    ...(keep ? { colors: 'keep' as const } : {}),
  };
}

/**
 * Reads what a person gave the Custom part: SVG code (anything that
 * starts with `<`) through the icons package's own reader, loaded when
 * first needed, or a name looked up in the sets the editor has. Nothing
 * is fetched: a name whose set the editor was not given is refused.
 */
function useCustomRead(text: string, icons: IconsValue): Read {
  const words = useEditorLabels().iconPicker;
  const source = text.trim();
  const [read, setRead] = React.useState<{ of: string; read: Read }>({
    of: '',
    read: { kind: 'empty' },
  });
  React.useEffect(() => {
    if (!source.startsWith('<')) return;
    let live = true;
    import('@drawsmith/icons/svg').then(
      ({ svgIconSet }) => {
        if (!live) return;
        const set = svgIconSet(
          { icon: source },
          { prefix: 'custom', glyphColors: 'keep' }
        );
        const glyph = set.get('custom:icon');
        const why = (set.explain('custom:icon') ?? '').replace(
          /^refused: /,
          ''
        );
        setRead({
          of: source,
          read: !glyph
            ? { kind: 'refused', message: words.refused(why) }
            : dataOf(glyph) > MAX_ICON_DATA
              ? { kind: 'refused', message: words.tooDetailed }
              : { kind: 'svg', glyph },
        });
      },
      () => {
        if (live)
          setRead({
            of: source,
            read: { kind: 'refused', message: words.readerMissing },
          });
      }
    );
    return () => {
      live = false;
    };
  }, [source, words]);
  if (source === '') return { kind: 'empty' };
  if (source.startsWith('<'))
    return read.of === source ? read.read : { kind: 'reading' };
  const glyph = NAME.test(source) ? icons.glyph(source) : undefined;
  if (glyph) return { kind: 'name', name: source, glyph };
  const colon = source.indexOf(':');
  const prefix = colon > 0 ? source.slice(0, colon) : undefined;
  const known =
    prefix === undefined ||
    icons.sets.some(
      s =>
        (s.set as { prefix?: unknown }).prefix === prefix ||
        s.names.some(n => n.startsWith(`${prefix}:`))
    );
  return {
    kind: 'refused',
    message:
      prefix !== undefined && !known
        ? words.setMissing(prefix)
        : words.nameMissing(source),
  };
}

/** The icon a document carries under a node's icon name, if any. */
function heldIcon(
  held: readonly DocIcon[] | undefined,
  name: string | undefined
): DocIcon | undefined {
  if (!name?.startsWith(DOC_PREFIX)) return undefined;
  const id = name.slice(DOC_PREFIX.length);
  return held?.find(icon => icon.id === id);
}

/** What `useKeptColours` gives. */
export interface KeptColours {
  /** The icon the document carries that the selected nodes draw, when
   *  they all draw one such icon. */
  readonly kept: DocIcon | undefined;
  /** Whether it is drawn in the colours its SVG gave. */
  readonly keeps: boolean;
  /** Draws it the other way: in its own colours, or in the node's. One
   *  undo step. False when the document could not take the change. */
  toggle(): boolean;
}

/**
 * The colours of the custom icon the selected nodes draw. An icon the
 * document carries is drawn in the node's icon colour unless it keeps the
 * colours of its SVG, as a logo does: the picker's Custom part and the
 * inspector's icon settings show the one switch, through this.
 */
export function useKeptColours(): KeptColours {
  const icons = useIcons();
  const held = useRead(s => s.doc.icons);
  const current = typeof icons.current === 'string' ? icons.current : undefined;
  const kept = heldIcon(held, current);
  return {
    kept,
    keeps: kept?.colors === 'keep',
    toggle: () =>
      kept !== undefined &&
      icons.addIcon(contentOf(kept, kept.colors !== 'keep')).ok,
  };
}

/** What `KeepColours` takes. */
export interface KeepColoursProps {
  checked: boolean;
  disabled?: boolean;
  onToggle(): void;
  [data: `data-${string}`]: string | undefined;
}

/** The switch that draws a custom icon in the colours its SVG gave. */
export function KeepColours({
  checked,
  disabled = false,
  onToggle,
  ...data
}: KeepColoursProps): React.JSX.Element {
  const words = useEditorLabels().iconPicker;
  return (
    <button
      type='button'
      role='switch'
      data-slot='icon-keep-colours'
      aria-checked={checked}
      disabled={disabled}
      className={cn(
        'group flex min-h-6 cursor-pointer items-center gap-2 text-start text-meta text-ink outline-none',
        'focus-visible:focus-ring disabled:cursor-not-allowed disabled:text-ink-soft'
      )}
      onClick={onToggle}
      {...data}
    >
      <span
        aria-hidden='true'
        className={cn(
          'relative h-4 w-7 shrink-0 rounded-pill border border-rule-strong bg-ground-raised',
          'group-aria-checked:border-ink group-aria-checked:bg-ink'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-2.5 rounded-pill bg-ink-soft start-0.5',
            'group-aria-checked:start-[14px] group-aria-checked:bg-ground'
          )}
        />
      </span>
      {words.keepColours}
    </button>
  );
}

/** The Custom part: an icon of one's own from SVG code, an SVG file or a
 *  name, with a preview of what will be used. */
function CustomIcon({ icons }: { icons: IconsValue }): React.JSX.Element {
  const words = useEditorLabels().iconPicker;
  const store = useDiagramStore();
  const id = React.useId();
  const file = React.useRef<HTMLInputElement>(null);
  const [text, setText] = React.useState('');
  const [keep, setKeep] = React.useState(false);
  const [problem, setProblem] = React.useState<string>();
  const read = useCustomRead(text, icons);
  // The icons the document carries, colours and all.
  const held = useRead(s => s.doc.icons);
  const docNames = icons.document.names;
  const current = typeof icons.current === 'string' ? icons.current : undefined;
  // With nothing given, the part shows the node's own custom icon, and
  // the switch changes how that one is drawn.
  const own = read.kind === 'empty' ? heldIcon(held, current) : undefined;
  const shown = read.kind === 'svg' || read.kind === 'name' ? read.glyph : own;
  const coloured = read.kind === 'svg' ? keep : own?.colors === 'keep';
  const message = read.kind === 'refused' ? read.message : problem;

  /** Keeps a glyph in the document and draws it on the selection. */
  const give = (content: DocIconContent): boolean => {
    const before = store.getState().doc;
    const out = icons.addIcon(content);
    const after = store.getState().doc;
    if (!out.ok) setProblem(words.notAdded);
    else if (after === before && (before.icons?.length ?? 0) >= LIMITS.docIcons)
      setProblem(words.full);
    else return true;
    return false;
  };
  const use = () => {
    setProblem(undefined);
    if (read.kind === 'name') {
      icons.setIcon(read.name);
      setText('');
    } else if (read.kind === 'svg' && give(contentOf(read.glyph, keep)))
      setText('');
  };
  const toggle = () => {
    setProblem(undefined);
    if (read.kind === 'svg') setKeep(k => !k);
    else if (own) give(contentOf(own, own.colors !== 'keep'));
  };
  const canSwitch = read.kind === 'svg' || own !== undefined;

  return (
    <div data-slot='icon-custom' className='grid gap-2.5'>
      {docNames.length > 0 ? (
        <div className='grid gap-1'>
          <span className={FIELD_LABEL}>{words.inDocument}</span>
          <IconGrid
            label={words.inDocument}
            names={docNames}
            glyph={name => heldIcon(held, name)}
            current={current}
            nameOf={name => words.customName(docNames.indexOf(name) + 1)}
            keepsColours={name => heldIcon(held, name)?.colors === 'keep'}
            onChoose={name => icons.setIcon(name)}
            rowsShown={Math.min(2, Math.ceil(docNames.length / COLUMNS))}
          />
        </div>
      ) : null}
      <div className='grid gap-1'>
        <label htmlFor={`${id}-source`} className={FIELD_LABEL}>
          {words.source}
        </label>
        <textarea
          id={`${id}-source`}
          data-slot='icon-source'
          dir='ltr'
          rows={3}
          spellCheck={false}
          autoComplete='off'
          placeholder={words.sourceHint}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${id}-problem` : undefined}
          className={cn(
            FIELD,
            'h-auto resize-none py-1.5 font-mono text-meta leading-snug'
          )}
          value={text}
          onChange={event => {
            setText(event.target.value);
            setProblem(undefined);
          }}
        />
        {message ? (
          <p
            id={`${id}-problem`}
            role='alert'
            data-slot='icon-problem'
            className='text-meta text-ink'
          >
            {message}
          </p>
        ) : null}
      </div>
      <div className='flex items-center gap-2'>
        <input
          ref={file}
          type='file'
          accept='.svg,image/svg+xml'
          data-slot='icon-file'
          aria-label={words.chooseFile}
          tabIndex={-1}
          className='sr-only'
          onChange={event => {
            const picked = event.target.files?.[0];
            // The same file can be chosen again.
            event.target.value = '';
            if (!picked) return;
            setProblem(undefined);
            if (picked.size > MAX_FILE) return setProblem(words.fileTooLarge);
            picked.text().then(
              content => setText(content),
              () => setProblem(words.fileNotRead)
            );
          }}
        />
        <Button
          variant='plain'
          size='sm'
          data-action='choose-icon-file'
          onClick={() => file.current?.click()}
        >
          {words.chooseFile}
        </Button>
      </div>
      <div className='flex items-center gap-3'>
        <span
          data-slot='icon-preview'
          role='img'
          aria-label={words.preview}
          data-empty={shown ? undefined : ''}
          className='grid size-14 shrink-0 place-items-center rounded-soft border border-rule bg-ground-raised text-ink'
        >
          <IconPicture
            glyph={shown}
            size={36}
            colors={coloured ? 'keep' : undefined}
          />
        </span>
        <div className='grid min-w-0 flex-1 gap-2'>
          <KeepColours
            checked={coloured}
            disabled={!canSwitch}
            onToggle={toggle}
          />
          <Button
            size='sm'
            data-action='use-icon'
            disabled={read.kind !== 'svg' && read.kind !== 'name'}
            onClick={use}
          >
            {words.use}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** What `IconPicker` takes. */
export interface IconPickerProps {
  className?: string;
}

/**
 * Chooses the selected nodes' icon. A search field narrows every set at
 * once. The sets are choices of their own, each with how many icons it
 * offers (or how many the search left), then Custom for an icon of one's
 * own. The grid draws the icons themselves, with the chosen one marked
 * and its name under the grid, and Remove icon takes the icon off.
 */
export function IconPicker({ className }: IconPickerProps): React.JSX.Element {
  const labels = useEditorLabels();
  const words = labels.iconPicker;
  const icons = useIcons();
  const id = React.useId();
  const search = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState<string | null>(null);
  const choices = React.useMemo(
    () => setChoices(icons.sets, words.unnamedSet),
    [icons.sets, words]
  );
  const current = typeof icons.current === 'string' ? icons.current : undefined;
  const [chosen, setChosen] = React.useState(() => {
    if (current?.startsWith(DOC_PREFIX)) return CUSTOM;
    const home = choices.find(c => current && c.names.includes(current));
    return (home ?? choices[0])?.key ?? CUSTOM;
  });
  const q = fold(query.trim());
  const found = React.useMemo(
    () =>
      new Map(
        choices.map(c => [
          c.key,
          q ? c.names.filter(n => fold(n).includes(q)) : c.names,
        ])
      ),
    [choices, q]
  );
  const key =
    chosen === CUSTOM || found.has(chosen)
      ? chosen
      : (choices[0]?.key ?? CUSTOM);
  const names = found.get(key) ?? [];
  const named = active ?? current;

  return (
    <div
      data-slot='icon-picker'
      className={cn('grid min-w-0 gap-2.5', className)}
    >
      <div className='flex h-8 items-center gap-2 rounded-soft border border-rule-strong bg-ground-raised px-2 has-[input:focus-visible]:border-hand has-[input:focus-visible]:shadow-[0_0_0_1px_var(--lw-hand)]'>
        <SearchIcon size={16} className='text-ink-soft' />
        <input
          ref={search}
          type='search'
          data-slot='icon-search'
          aria-label={words.search}
          aria-controls={`${id}-grid`}
          placeholder={words.search}
          autoComplete='off'
          spellCheck={false}
          className='h-full min-w-0 flex-1 bg-transparent text-ui font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink-soft [&::-webkit-search-cancel-button]:hidden'
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (composing(event.nativeEvent)) return;
            if (event.key === 'ArrowDown') {
              // Down from the field goes into the grid.
              event.preventDefault();
              document.getElementById(`${id}-grid`)?.focus();
            } else if (event.key === 'Enter') {
              event.preventDefault();
              const only = names[0];
              if (key !== CUSTOM && only !== undefined) icons.setIcon(only);
            }
          }}
        />
      </div>
      <RadioGroupPrimitive.Root
        data-slot='icon-sets'
        aria-label={words.sets}
        orientation='horizontal'
        value={key}
        onValueChange={next => {
          setChosen(next);
          // The icon the keys or the pointer were on belongs to the grid
          // that is now gone.
          setActive(null);
        }}
        className='flex flex-wrap gap-1'
      >
        {[
          ...choices.map(c => ({
            key: c.key,
            label: c.label,
            count: found.get(c.key)?.length ?? 0,
          })),
          { key: CUSTOM, label: words.custom, count: undefined },
        ].map(c => (
          <RadioGroupPrimitive.Item
            key={c.key}
            value={c.key}
            data-slot='icon-set'
            data-set={c.key}
            className={cn(
              'flex h-7 cursor-pointer items-center gap-1.5 rounded-pill border border-rule-strong bg-ground-raised px-2.5 text-meta font-medium text-ink',
              'outline-none hover:text-hand-ink focus-visible:focus-ring',
              'data-[state=checked]:border-ink data-[state=checked]:bg-ink data-[state=checked]:text-ground'
            )}
          >
            {c.label}
            {c.count !== undefined ? (
              <span
                data-slot='icon-set-count'
                className='tabular-nums opacity-70'
              >
                {words.count(c.count)}
              </span>
            ) : null}
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
      {key === CUSTOM ? (
        <CustomIcon icons={icons} />
      ) : (
        <>
          <div>
            {names.length > 0 ? (
              <IconGrid
                id={`${id}-grid`}
                label={words.grid}
                names={names}
                glyph={icons.glyph}
                current={current}
                onChoose={name => icons.setIcon(name)}
                onActive={setActive}
                onType={text => {
                  setQuery(was => was + text);
                  search.current?.focus();
                }}
              />
            ) : (
              <p
                data-slot='icon-empty'
                className='grid place-items-center rounded-soft border border-rule px-3 text-center text-meta text-ink-soft'
                style={{ height: ROWS_SHOWN * CELL + 2 }}
              >
                {words.none}
              </p>
            )}
          </div>
          <div role='status' className='sr-only'>
            {q ? words.found(names.length) : ''}
          </div>
        </>
      )}
      <div className='flex min-h-7 items-center justify-between gap-2'>
        <span
          data-slot='icon-name'
          dir='ltr'
          className={cn(
            'min-w-0 truncate text-meta',
            named ? 'font-medium text-ink' : 'text-ink-soft'
          )}
        >
          {icons.current === MIXED
            ? labels.mixed
            : named === undefined
              ? words.noIcon
              : named.startsWith(DOC_PREFIX)
                ? words.custom
                : named}
        </span>
        <Button
          variant='plain'
          size='sm'
          data-action='remove-icon'
          disabled={icons.current === null || icons.current === undefined}
          onClick={() => icons.setIcon(null)}
        >
          {words.remove}
        </Button>
      </div>
    </div>
  );
}
