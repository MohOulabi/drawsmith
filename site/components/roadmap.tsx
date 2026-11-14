'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Toggle } from '@/components/ui/toggle';
import {
  AREA_NAMES,
  KIND_NAMES,
  ROADMAP,
  ROADMAP_AREAS,
  ROADMAP_COLUMNS,
  ROADMAP_KINDS,
  type RoadmapArea,
  type RoadmapItem,
  type RoadmapKind,
} from '~/lib/roadmap';

/** Words with `names` in backticks set as code. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split('`').map((part, i) =>
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of one text
          <code key={i}>{part}</code>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of one text
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

/** An item's two tags: its kind and its area, each a word on a quiet
 *  tint of its pigment, so neither rests on colour alone. */
function Tags({ item }: { item: RoadmapItem }) {
  return (
    <span className='roadmap-tags'>
      <span className='roadmap-tag' data-kind={item.kind}>
        {KIND_NAMES[item.kind]}
      </span>
      <span className='roadmap-tag' data-area={item.area}>
        {AREA_NAMES[item.area]}
      </span>
    </span>
  );
}

/** An item's links, after its words. */
function Links({ item }: { item: RoadmapItem }) {
  if (!item.links?.length) return null;
  return (
    <p className='roadmap-links'>
      {item.links.map(link =>
        link.href.startsWith('/') ? (
          <Link key={link.href} href={link.href}>
            {link.label}
          </Link>
        ) : (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        )
      )}
    </p>
  );
}

/** The id the address names, without its `#`. */
function hashId(): string {
  return decodeURIComponent(window.location.hash.slice(1));
}

/** One set of filter toggles: none on shows every item. */
function Filters<T extends string>({
  label,
  values,
  names,
  on,
  onChange,
}: {
  label: string;
  values: readonly T[];
  names: Record<T, string>;
  on: ReadonlySet<T>;
  onChange: (next: Set<T>) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of toggles named as one group, not a form's fieldset
    <div className='roadmap-filter' role='group' aria-label={label}>
      <span className='roadmap-filter-label' aria-hidden='true'>
        {label}
      </span>
      {values.map(value => (
        <Toggle
          key={value}
          size='sm'
          pressed={on.has(value)}
          onPressedChange={pressed => {
            const next = new Set(on);
            if (pressed) next.add(value);
            else next.delete(value);
            onChange(next);
          }}
          data-filter={value}
        >
          {names[value]}
        </Toggle>
      ))}
    </div>
  );
}

/**
 * The roadmap as a board anyone can read and nobody can edit: a column for
 * each status, a card for each item showing its title and its tags, and
 * the item's words in a dialog when a card is pressed, at the item's own
 * address (`#<id>`), so a card can be linked to. Before the page's script
 * runs (and with none) the same items are lists under their headings with
 * their words showing.
 */
export function Roadmap() {
  const [live, setLive] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Set<RoadmapKind>>(new Set());
  const [areas, setAreas] = useState<Set<RoadmapArea>>(new Set());

  // The address names an item: open it, now and whenever it changes.
  useEffect(() => {
    setLive(true);
    const read = () => {
      const id = hashId();
      if (ROADMAP.some(item => item.id === id)) setOpen(id);
      else setOpen(null);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const show = useCallback((id: string | null) => {
    setOpen(id);
    const url = `${window.location.pathname}${window.location.search}${id ? `#${id}` : ''}`;
    window.history.replaceState(window.history.state, '', url);
  }, []);

  const shown = useMemo(
    () =>
      ROADMAP.filter(
        item =>
          (kinds.size === 0 || kinds.has(item.kind)) &&
          (areas.size === 0 || areas.has(item.area))
      ),
    [kinds, areas]
  );
  const item = ROADMAP.find(i => i.id === open);
  // The item stays in the dialog while it closes, so the dialog can give
  // focus back to the card that opened it.
  const last = useRef<RoadmapItem | undefined>(undefined);
  if (item) last.current = item;
  const inDialog = item ?? last.current;

  return (
    <div className='roadmap' data-live={live ? '' : undefined}>
      {live ? (
        <div className='roadmap-filters'>
          <Filters
            label='Kind'
            values={ROADMAP_KINDS}
            names={KIND_NAMES}
            on={kinds}
            onChange={setKinds}
          />
          <Filters
            label='Area'
            values={ROADMAP_AREAS}
            names={AREA_NAMES}
            on={areas}
            onChange={setAreas}
          />
          <p className='roadmap-count' role='status'>
            {shown.length === ROADMAP.length
              ? `${ROADMAP.length} items`
              : `${shown.length} of ${ROADMAP.length} items`}
          </p>
        </div>
      ) : null}
      <div className='roadmap-board'>
        {ROADMAP_COLUMNS.map(column => {
          const items = shown.filter(i => i.status === column.status);
          return (
            <section
              key={column.id}
              className='roadmap-column'
              aria-labelledby={column.id}
              data-status={column.status}
            >
              <h2 id={column.id}>
                {column.title}
                <span className='roadmap-column-count'>{items.length}</span>
              </h2>
              <p className='roadmap-column-note'>{column.note}</p>
              {items.length ? (
                <ul>
                  {items.map(i => (
                    <li key={i.id} id={live ? undefined : i.id}>
                      {live ? (
                        <button
                          type='button'
                          className='roadmap-card'
                          onClick={() => show(i.id)}
                          aria-haspopup='dialog'
                          data-item={i.id}
                        >
                          <span className='roadmap-card-title'>{i.title}</span>
                          <Tags item={i} />
                        </button>
                      ) : (
                        <article className='roadmap-card'>
                          <h3 className='roadmap-card-title'>{i.title}</h3>
                          <Tags item={i} />
                          <p className='roadmap-words'>
                            <Words text={i.description} />
                          </p>
                          <Links item={i} />
                        </article>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='roadmap-empty'>
                  Nothing here with these filters.
                </p>
              )}
            </section>
          );
        })}
      </div>
      <Dialog
        open={!!item}
        onOpenChange={next => {
          if (!next) show(null);
        }}
      >
        {inDialog ? (
          <DialogContent className='roadmap-dialog' data-item={inDialog.id}>
            <DialogHeader>
              <DialogTitle>{inDialog.title}</DialogTitle>
              <Tags item={inDialog} />
            </DialogHeader>
            <DialogDescription className='roadmap-words'>
              <Words text={inDialog.description} />
            </DialogDescription>
            <Links item={inDialog} />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
