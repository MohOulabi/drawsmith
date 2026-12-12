'use client';

// The inspector's Rows section: the rows of one table, class or other box
// of rows as a small grid, one line per row and one field per cell, with
// buttons to move, delete and add rows and parts. It is built on
// `useRows` alone, so a host can build the same panel.

import type { Member } from '@drawsmith/core';
import { readMember, writeMember } from '@drawsmith/core/document';
import {
  type RowsCompartment,
  type RowTarget,
  useRows,
} from '@drawsmith/react/edit';
import * as React from 'react';
import {
  composing,
  FIELD,
  InspectorSection,
  TextField,
  useRead,
} from '@/components/editor/fields';
import { Allowed } from '@/components/editor/inspector-parts';
import {
  type EditorLabels,
  useEditorLabels,
  type VisibilityName,
} from '@/components/editor/labels';
import { ChevronDownIcon } from '@/components/icons/chevron-down';
import { ChevronUpIcon } from '@/components/icons/chevron-up';
import { DeleteIcon } from '@/components/icons/delete';
import { PlusIcon } from '@/components/icons/plus';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** The key marks the key chooser offers, after none. */
const KEYS = ['PK', 'FK', 'UK', 'PK, FK'] as const;

/** A chooser's value for a key: Radix keeps the empty string for no
 *  value, so every value carries this mark first. */
const KEY_VALUE = 'key:';

const VISIBILITY: readonly (readonly [Member['visibility'], VisibilityName])[] =
  [
    ['', 'none'],
    ['+', 'public'],
    ['-', 'private'],
    ['#', 'protected'],
    ['~', 'package'],
  ];

/** Icon buttons at the end of a line: small under a mouse, a finger's
 *  width on a coarse pointer. */
const ROW_BUTTON = 'pointer-coarse:size-11';

/** A line's place, for the field to focus once it is drawn. */
function cellKey(compartment: number, row: number, column: number): string {
  return `${compartment}:${row}:${column}`;
}

/** Brings the line a row selected elsewhere into view, without moving
 *  focus. */
function reveal(el: HTMLElement | null): void {
  el?.scrollIntoView({ block: 'nearest' });
}

/** The words of a part's heading. */
function partTitle(
  words: EditorLabels,
  index: number,
  count: number,
  isClass: boolean
): string {
  if (isClass && count === 2)
    return index === 0 ? words.attributes : words.methods;
  return words.rowPart(index + 1);
}

/** What a cell field takes. */
interface CellProps {
  label: string;
  /** The column's name, shown while the cell is empty. */
  placeholder: string;
  value: string;
  cell: string;
  focusNow: boolean;
  onFocused(): void;
  onCommit(text: string): void;
  /** Enter: the text is kept, then this moves on. */
  onEnter(): void;
  onFocus(): void;
}

/** One cell: its text set on Enter or on leaving it, Escape putting the
 *  old text back. */
function CellField({
  label,
  placeholder,
  value,
  cell,
  focusNow,
  onFocused,
  onCommit,
  onEnter,
  onFocus,
}: CellProps): React.JSX.Element {
  const [draft, setDraft] = React.useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      type='text'
      dir='auto'
      aria-label={label}
      placeholder={placeholder}
      data-cell={cell}
      value={draft ?? value}
      className={FIELD}
      ref={
        focusNow
          ? el => {
              el?.focus();
              onFocused();
            }
          : undefined
      }
      onChange={e => setDraft(e.target.value)}
      onFocus={onFocus}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter' && !composing(e.nativeEvent)) {
          e.preventDefault();
          commit();
          onEnter();
        } else if (e.key === 'Escape' && draft !== null) {
          e.preventDefault();
          e.stopPropagation();
          setDraft(null);
        }
      }}
    />
  );
}

/** A small chooser inside a line. */
function LineChoice({
  label,
  value,
  options,
  onChange,
  onFocus,
  field,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange(value: string): void;
  onFocus(): void;
  field: string;
}): React.JSX.Element {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label={label}
        data-field={field}
        onFocus={onFocus}
        className='pointer-coarse:h-11'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(o => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One part: its heading, a line per row, and Add row. */
function Part({
  part,
  index,
  parts,
  total,
  before,
  isClass,
  pending,
  setPending,
}: {
  part: RowsCompartment;
  index: number;
  parts: number;
  /** Rows in every part, and in the parts before this one. */
  total: number;
  before: number;
  isClass: boolean;
  pending: string | null;
  setPending(cell: string | null): void;
}): React.JSX.Element {
  const words = useEditorLabels();
  const rows = useRows();
  const list = React.useRef<HTMLUListElement>(null);
  const count = part.cells.length;
  const table = part.form === 'table';
  const members = !table && isClass;
  // A new row opens on its name, since most rows have no key.
  const first = members ? 0 : Math.max(0, part.columns.indexOf('name'));
  const select = (target: RowTarget) => {
    const s = rows.selected;
    if (
      s?.compartment === target.compartment &&
      s.row === target.row &&
      s.column === target.column
    )
      return;
    rows.select(target);
  };
  // Enter moves to the same column of the next row, and on the last row
  // adds one and opens it.
  const next = (row: number, column: number) => {
    const below = list.current?.querySelector<HTMLInputElement>(
      `[data-cell="${cellKey(index, row + 1, column)}"]`
    );
    if (below) below.focus();
    else {
      rows.add({ compartment: index, row });
      setPending(cellKey(index, row + 1, column));
    }
  };
  return (
    <fieldset data-part={index} className='grid min-w-0 gap-1.5'>
      <legend className='mb-1.5 text-meta font-[650] text-ink-soft'>
        {partTitle(words, index, parts, isClass)}
      </legend>
      <ul ref={list} className='grid gap-2'>
        {part.cells.map((cells, r) => {
          const place = before + r + 1;
          const current =
            rows.selected?.compartment === index && rows.selected.row === r;
          const at = (column?: number): RowTarget =>
            column === undefined
              ? { compartment: index, row: r }
              : { compartment: index, row: r, column };
          const columnName = (column: number) =>
            members
              ? words.member
              : words.rowColumn(part.columns[column] ?? 'text', column + 1);
          const name = (column: string) => words.rowCell(column, place, total);
          const field = (column: number) => (
            <CellField
              key={column}
              label={name(columnName(column))}
              placeholder={columnName(column)}
              value={
                members
                  ? readMember(cells[0] ?? '').text
                  : (cells[column] ?? '')
              }
              cell={cellKey(index, r, column)}
              focusNow={pending === cellKey(index, r, column)}
              onFocused={() => setPending(null)}
              onFocus={() => select(at(column))}
              onEnter={() => next(r, column)}
              onCommit={text =>
                rows.setCell(
                  at(column),
                  members
                    ? writeMember({
                        visibility: readMember(cells[0] ?? '').visibility,
                        text,
                      })
                    : text
                )
              }
            />
          );
          const cellsOf = (): React.ReactNode => {
            if (members) {
              const member = readMember(cells[0] ?? '');
              return (
                <>
                  <LineChoice
                    field='visibility'
                    label={name(words.visibility)}
                    value={
                      VISIBILITY.find(([m]) => m === member.visibility)?.[1] ??
                      'none'
                    }
                    options={VISIBILITY.map(([, v]) => ({
                      value: v,
                      label: words.visibilities[v],
                    }))}
                    onFocus={() => select(at(0))}
                    onChange={v => {
                      const mark =
                        VISIBILITY.find(([, n]) => n === v)?.[0] ?? '';
                      if (mark !== member.visibility)
                        rows.setCell(
                          at(0),
                          writeMember({ visibility: mark, text: member.text })
                        );
                    }}
                  />
                  {field(0)}
                </>
              );
            }
            return part.columns.map((role, c) => {
              if (role !== 'key') return field(c);
              const key = cells[c] ?? '';
              const known = (KEYS as readonly string[]).includes(key);
              return (
                <LineChoice
                  // biome-ignore lint/suspicious/noArrayIndexKey: columns are places
                  key={c}
                  field='key'
                  label={name(words.rowColumn('key', c + 1))}
                  value={KEY_VALUE + key}
                  options={[
                    { value: KEY_VALUE, label: words.noKey },
                    ...KEYS.map(k => ({ value: KEY_VALUE + k, label: k })),
                    ...(key && !known
                      ? [{ value: KEY_VALUE + key, label: key }]
                      : []),
                  ]}
                  onFocus={() => select(at(c))}
                  onChange={v => {
                    const chosen = v.slice(KEY_VALUE.length);
                    if (chosen !== key) rows.setCell(at(c), chosen);
                  }}
                />
              );
            });
          };
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a row is a place
              key={r}
              ref={current ? reveal : undefined}
              aria-label={words.rowLine(place, total)}
              aria-current={current ? 'true' : undefined}
              data-row={r}
              data-current={current ? '' : undefined}
              className={cn(
                'grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1.5 rounded-soft p-0.5',
                current && 'bg-hand-wash'
              )}
            >
              <div
                className={cn(
                  'grid gap-1',
                  members
                    ? 'grid-cols-[4.75rem_minmax(0,1fr)]'
                    : part.columns.length > 1
                      ? 'grid-cols-2'
                      : 'grid-cols-1'
                )}
              >
                {cellsOf()}
              </div>
              <div className='flex items-center'>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  className={ROW_BUTTON}
                  data-action='move-row-up'
                  aria-label={words.moveRowUp}
                  title={words.moveRowUp}
                  disabled={place === 1}
                  onFocus={() => select(at())}
                  onClick={() => rows.move(at(), 'before')}
                >
                  <ChevronUpIcon />
                </Button>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  className={ROW_BUTTON}
                  data-action='move-row-down'
                  aria-label={words.moveRowDown}
                  title={words.moveRowDown}
                  disabled={place === total}
                  onFocus={() => select(at())}
                  onClick={() => rows.move(at(), 'after')}
                >
                  <ChevronDownIcon />
                </Button>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  className={ROW_BUTTON}
                  data-action='delete-row'
                  aria-label={words.deleteRow}
                  title={words.deleteRow}
                  onFocus={() => select(at())}
                  onClick={() => rows.remove(at())}
                >
                  <DeleteIcon />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Button
        variant='plain'
        size='sm'
        className='justify-self-start pointer-coarse:h-11'
        data-action='add-row'
        onClick={() => {
          rows.add({ compartment: index, row: count - 1 });
          setPending(cellKey(index, count, first));
        }}
      >
        <PlusIcon />
        {words.addRow}
      </Button>
    </fieldset>
  );
}

/**
 * The rows of the one selected node that has compartments: its
 * stereotype, then each part as a grid with a line per row. A table line
 * has a key chooser and a field per other column, a class member a
 * visibility chooser and one field, any other row one field; each line
 * ends with Move row up, Move row down and Delete row. Focus in a line
 * selects that row on the canvas, and a row selected there is shown as
 * current here. Every change is one undo step.
 */
export function RowsSection(): React.JSX.Element | null {
  const words = useEditorLabels();
  const rows = useRows();
  const kind = useRead(s => s.doc.kind);
  const isClass = kind === 'class';
  const [pending, setPending] = React.useState<string | null>(null);
  if (rows.id === null) return null;
  const parts = rows.compartments;
  const total = parts.reduce((n, p) => n + p.cells.length, 0);
  let before = 0;
  return (
    <InspectorSection title={words.rows} data-section='rows'>
      <Allowed on={rows.enabled}>
        <TextField
          data-field='stereotype'
          label={words.stereotype}
          value={rows.stereotype}
          onCommit={text => rows.setStereotype(text)}
        />
        {parts.map((part, i) => {
          const start = before;
          before += part.cells.length;
          return (
            <Part
              // biome-ignore lint/suspicious/noArrayIndexKey: a part is a place
              key={i}
              part={part}
              index={i}
              parts={parts.length}
              total={total}
              before={start}
              isClass={isClass}
              pending={pending}
              setPending={setPending}
            />
          );
        })}
        <Button
          variant='plain'
          size='sm'
          className='justify-self-start pointer-coarse:h-11'
          data-action='add-part'
          onClick={() => {
            rows.add({ compartment: parts.length, row: -1 });
            setPending(cellKey(parts.length, 0, kind === 'er' ? 1 : 0));
          }}
        >
          <PlusIcon />
          {words.addPart}
        </Button>
      </Allowed>
    </InspectorSection>
  );
}
