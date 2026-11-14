'use client';

import type { Id } from '@drawsmith/core';
import {
  ariaKeys,
  type ElementMatch,
  FIND_ACTION,
  formatKeys,
  useEditorSession,
  useFindElements,
  useKeyAction,
  useKeymap,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { composing } from '@/components/editor/fields';
import { FindHostContext } from '@/components/editor/find';
import { useEditorLabels } from '@/components/editor/labels';
import { SearchIcon } from '@/components/icons/search';
import { cn } from '@/lib/utils';

/** What the element list does when a find moves: `step` selects a match
 *  and brings it into view; `down` moves focus into the tree and says
 *  whether there was anything to move into. */
export interface ElementFindMoves {
  step(id: Id): void;
  down(): boolean;
}

/** A find over the element list's tree, as `useElementFind` keeps it. */
export interface ElementFind {
  /** What is typed. */
  readonly query: string;
  /** Whether anything but spaces is typed. */
  readonly finding: boolean;
  /** The elements whose words hold it, in the list's order. */
  readonly matches: readonly ElementMatch[];
  /** The same, by id. */
  readonly matchOf: ReadonlyMap<Id, ElementMatch>;
  /** The matches and the groups round them, or null when not finding. */
  readonly keep: ReadonlySet<Id> | null;
  /** The groups shut while finding, apart from those shut before. */
  readonly closed: ReadonlySet<Id>;
  /** Opens or shuts a group while finding. */
  readonly setClosed: React.Dispatch<React.SetStateAction<ReadonlySet<Id>>>;
  /** The match the last Enter stepped to, or -1. */
  readonly stepAt: number;
  /** The field's ref, value and handlers, for `ElementFindField`. */
  readonly field: ElementFindBinding;
}

/** Every element's group, by the element's id. */
export type ParentMap = ReadonlyMap<Id, Id>;

/**
 * The element list's find: what is typed, the matches, the groups kept
 * round them, the groups shut while finding, and the field's keys. Enter
 * and Shift+Enter step through the matches with `moves.step`, opening
 * what holds each; Down goes into the tree; Escape empties the field and
 * gives focus back to where it was. Inside an `EditorShell` the field is
 * offered to the shell, which sends it Mod+F (`FIND_ACTION`) from
 * anywhere in it; alone, it takes Mod+F from the canvas.
 */
export function useElementFind(
  parents: ParentMap,
  moves: ElementFindMoves
): ElementFind {
  const findHost = React.useContext(FindHostContext);
  const session = useEditorSession();
  const input = React.useRef<HTMLInputElement>(null);
  const back = React.useRef<Element | null>(null);
  const [query, setQuery] = React.useState('');
  const [step, setStep] = React.useState({ query: '', at: -1 });
  const [closed, setClosed] = React.useState<ReadonlySet<Id>>(() => new Set());
  const matches = useFindElements(query);
  const finding = query.trim() !== '';
  const stepAt = step.query === query ? step.at : -1;
  const matchOf = React.useMemo(
    () => new Map(matches.map(m => [m.id, m])),
    [matches]
  );
  // The matches, and the groups round them so the tree still reads.
  const keep = React.useMemo(() => {
    if (!finding) return null;
    const out = new Set<Id>();
    for (const m of matches)
      for (
        let at: Id | undefined = m.id;
        at !== undefined;
        at = parents.get(at)
      )
        out.add(at);
    return out;
  }, [finding, matches, parents]);
  const focusField = React.useCallback(() => {
    const el = input.current;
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
    for (let p = parents.get(match.id); p !== undefined; p = parents.get(p))
      up.push(p);
    if (up.some(p => closed.has(p)))
      setClosed(was => new Set([...was].filter(p => !up.includes(p))));
    moves.step(match.id);
  };

  /** Ends a find: the field emptied and focus given back to where it was
   *  before the field had it. */
  const endFind = () => {
    setQuery('');
    setClosed(new Set());
    const to = back.current;
    back.current = null;
    findHost?.ended();
    if (to instanceof HTMLElement && to.isConnected) to.focus();
    else session?.focus();
  };

  return {
    query,
    finding,
    matches,
    matchOf,
    keep,
    closed,
    setClosed,
    stepAt,
    field: {
      ref: input,
      value: query,
      onChange: e => setQuery(e.currentTarget.value),
      onFocus: e => {
        const from = e.relatedTarget;
        if (from && !e.currentTarget.contains(from)) back.current = from;
      },
      onKeyDown: e => {
        if (e.key === 'Enter' && !composing(e.nativeEvent)) {
          e.preventDefault();
          stepBy(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          endFind();
        } else if (e.key === 'ArrowDown') {
          // Down into what was found.
          if (moves.down()) e.preventDefault();
        }
      },
    },
  };
}

/** What `ElementFindField` takes. */
export interface ElementFindFieldProps {
  /** The find, from `useElementFind`. */
  readonly find: ElementFind;
  /** The tree the field narrows, by id. */
  readonly controls: string;
  /** The name of the match the last Enter stepped to while its row is
   *  shown, for the status region. */
  readonly stepped: string | undefined;
}

/** The field's ref, value and handlers, as `useElementFind` gives them. */
export interface ElementFindBinding {
  readonly ref: React.RefObject<HTMLInputElement | null>;
  readonly value: string;
  readonly onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  readonly onFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
  readonly onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

/** The element list's find field: the field with its glyph, the count of
 *  matches or the key that reaches it, and a status region that says how
 *  many were found and which was stepped to. */
export function ElementFindField({
  find,
  controls,
  stepped,
}: ElementFindFieldProps): React.JSX.Element {
  const words = useEditorLabels();
  const { keymap, platform } = useKeymap();
  const findBound = keymap.actionShortcut(FIND_ACTION);
  const findKeys = findBound
    ? {
        label: formatKeys(findBound, { platform }),
        aria: ariaKeys(findBound, { platform }),
      }
    : undefined;
  const { finding, matches, stepAt, field } = find;
  return (
    <div className='shrink-0 px-2 pb-1.5'>
      {/* The field draws its own frame, so focus shows on it; the
          glyph and the count sit inside it. */}
      <div className='relative flex h-7 items-center text-ink-soft'>
        <SearchIcon
          size={16}
          className='pointer-events-none absolute start-2'
        />
        <input
          ref={field.ref}
          type='search'
          data-slot='element-search'
          aria-label={words.find}
          aria-controls={controls}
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
          value={field.value}
          onChange={field.onChange}
          onFocus={field.onFocus}
          onKeyDown={field.onKeyDown}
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
          : stepped !== undefined
            ? `${words.foundAt(stepAt + 1, matches.length)}: ${stepped}`
            : words.found(matches.length)}
      </span>
    </div>
  );
}
