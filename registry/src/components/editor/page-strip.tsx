'use client';

import type { DiagramPage } from '@drawsmith/core/file';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { BarButton } from '@/components/editor/bar-button';
import { useEditorLabels } from '@/components/editor/labels';
import { MoreIcon } from '@/components/icons/more';
import { PlusIcon } from '@/components/icons/plus';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Toolbar } from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';

/** A page the strip put aside, which its Undo brings back. */
export interface DeletedPage {
  /** The name it was shown by. */
  readonly name: string;
}

/** What `PageStrip` takes: the pages, which is shown, what to call each,
 *  and what each control asks for. */
export interface PageStripProps {
  /** The pages, in tab order. */
  pages: readonly DiagramPage[];
  /** The id of the page shown. */
  current: string;
  /** The name a page is shown by. */
  nameOf(page: DiagramPage): string;
  /** The id of what the tabs show, the canvas, for `aria-controls`. */
  controls?: string;
  /** Changes nothing, only shows: no adding, renaming, moving or
   *  deleting. */
  readOnly?: boolean;
  /** No page may be added: the file has as many as it may hold. */
  full?: boolean;
  onShow(id: string): void;
  onAdd(): void;
  onRename(id: string, name: string): void;
  onDuplicate(id: string): void;
  /** Moves a page to `to`, its new place from 0. */
  onMove(id: string, to: number): void;
  onDelete(id: string): void;
  /** The page last deleted, while its Undo is offered; null for none. */
  deleted: DeletedPage | null;
  onUndoDelete(): void;
  /** The deleted page's line went: it timed out or was closed. */
  onDeletedGone(): void;
  /** What a screen reader is told of the last change. */
  said: string;
  className?: string;
}

/** How long the line a deleted page leaves stays, in milliseconds, while
 *  neither the pointer nor the keys are on it. */
export const DELETED_PAGE_MS = 8000;

/** How far a press on a tab moves before it is a drag, in pixels. */
const DRAG_START = 4;

/** A drag of a tab: which page, where it began, and the place it would
 *  land in (from 0) once it moved far enough. */
interface Drag {
  readonly id: string;
  readonly x: number;
  readonly pointer: number;
  readonly to: number | null;
}

/** The place among `tabs` a tab dragged to `x` (in the page's pixels)
 *  lands in, read from the tabs' middles as they are laid out, so it
 *  holds in either direction. `from` is the dragged tab's own place. */
export function dropPlace(
  middles: readonly number[],
  x: number,
  rtl: boolean,
  from: number
): number {
  let before = 0;
  for (const [i, middle] of middles.entries()) {
    if (i === from) continue;
    if (rtl ? x < middle : x > middle) before++;
  }
  return before;
}

/**
 * The strip of page tabs an editor given a file shows under its canvas: a
 * WAI-ARIA tablist with one tab stop, whose arrow keys move between the
 * tabs in the reading direction and whose Enter shows the page reached;
 * F2 renames a page in place, Delete deletes it, Alt with Shift and an
 * arrow moves it, and a drag moves it too. After the tabs, a button adds a
 * page and a menu acts on the page shown. A page deleted leaves a line
 * with Undo, which stays while the pointer or the keys are on it. Many
 * pages scroll along the strip, which never wraps.
 */
export function PageStrip(props: PageStripProps): React.JSX.Element {
  const {
    pages,
    current,
    nameOf,
    readOnly = false,
    deleted,
    onDeletedGone,
  } = props;
  const words = useEditorLabels();
  const dir = Direction.useDirection();
  const rtl = dir === 'rtl';
  const id = React.useId();
  const list = React.useRef<HTMLDivElement>(null);
  const [focused, setFocused] = React.useState(current);
  const [renaming, setRenaming] = React.useState<string | null>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const dragged = React.useRef(false);
  // Set when the menu's Rename is chosen, so the menu, closing, leaves
  // the keys to the field for the name.
  const renamingRef = React.useRef(false);

  // The tab stop follows the page shown, and stays on a page that is.
  const stop = pages.some(p => p.id === focused) ? focused : current;
  React.useEffect(() => setFocused(current), [current]);

  // The tab shown is kept in sight as pages change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a page added or taken away moves the tabs
  React.useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-page="${CSS.escape(current)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current, pages.length]);

  const tabOf = (page: string) =>
    list.current?.querySelector<HTMLElement>(
      `[role=tab][data-page="${CSS.escape(page)}"]`
    ) ?? null;
  const focusTab = (page: string) => {
    setFocused(page);
    // After the render that gives it the tab stop.
    requestAnimationFrame(() => tabOf(page)?.focus());
  };

  const placeOf = (page: string) => pages.findIndex(p => p.id === page);
  const move = (page: string, step: number) => {
    const at = placeOf(page);
    const to = Math.max(0, Math.min(pages.length - 1, at + step));
    if (to !== at) props.onMove(page, to);
    focusTab(page);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>, page: string) => {
    const at = placeOf(page);
    // The arrows go by what the page shows: towards the reading end is
    // later.
    const later = rtl ? 'ArrowLeft' : 'ArrowRight';
    const earlier = rtl ? 'ArrowRight' : 'ArrowLeft';
    const step = e.key === later ? 1 : e.key === earlier ? -1 : 0;
    if (step !== 0 && e.altKey && e.shiftKey) {
      e.preventDefault();
      if (!readOnly) move(page, step);
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    let next: number | null = null;
    if (step !== 0) next = (at + step + pages.length) % pages.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = pages.length - 1;
    if (next !== null) {
      e.preventDefault();
      focusTab((pages[next] as DiagramPage).id);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      props.onShow(page);
    } else if (e.key === 'F2' && !readOnly) {
      e.preventDefault();
      setRenaming(page);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !readOnly) {
      e.preventDefault();
      if (pages.length > 1) props.onDelete(page);
    }
  };

  /** Where a tab dragged to `x` lands, from 0 among the pages. */
  const landingAt = (x: number, page: string) =>
    dropPlace(
      pages.map(p => {
        const r = tabOf(p.id)?.getBoundingClientRect();
        return r ? r.left + r.width / 2 : 0;
      }),
      x,
      rtl,
      placeOf(page)
    );

  // A drag along the strip moves a tab; a press that does not move is a
  // click, which shows the page.
  const onPointerDown = (e: React.PointerEvent<HTMLElement>, page: string) => {
    if (readOnly || e.button !== 0 || renaming) return;
    dragged.current = false;
    setDrag({ id: page, x: e.clientX, pointer: e.pointerId, to: null });
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (drag.to === null && Math.abs(e.clientX - drag.x) < DRAG_START) return;
    if (drag.to === null) {
      dragged.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const to = landingAt(e.clientX, drag.id);
    if (to !== drag.to) setDrag({ ...drag, to });
  };
  // The place is read again where the pointer is let go, as the last
  // move may not have been drawn yet.
  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const to = dragged.current ? landingAt(e.clientX, drag.id) : null;
    if (to !== null && to !== placeOf(drag.id)) props.onMove(drag.id, to);
    setDrag(null);
  };

  // Where the line that shows a dragged tab's landing place stands, in
  // the list's own pixels from its start edge.
  // biome-ignore lint/correctness/useExhaustiveDependencies: read from the laid-out tabs
  const landing = React.useMemo(() => {
    if (!drag || drag.to === null || !list.current) return null;
    const others = pages.filter(p => p.id !== drag.id);
    const box = list.current.getBoundingClientRect();
    const scroll = list.current.scrollLeft;
    const edge = (tab: HTMLElement | null, end: boolean) => {
      const r = tab?.getBoundingClientRect();
      if (!r) return 0;
      const x = end !== rtl ? r.right : r.left;
      return x - box.left + scroll;
    };
    const after = others[drag.to - 1];
    const before = others[drag.to];
    return after
      ? edge(tabOf(after.id), true)
      : before
        ? edge(tabOf(before.id), false)
        : 0;
  }, [drag, pages, rtl]);

  const currentPage = pages.find(p => p.id === current) ?? pages[0];
  const currentName = currentPage ? nameOf(currentPage) : '';
  const at = placeOf(current);

  return (
    <div
      data-slot='page-strip'
      data-dragging={drag?.to != null ? '' : undefined}
      className={cn(
        'relative flex h-9 min-w-0 shrink-0 items-stretch border-t border-rule bg-ground-sunk',
        props.className
      )}
    >
      <div
        ref={list}
        role='tablist'
        aria-label={words.pages}
        aria-orientation='horizontal'
        data-slot='page-tabs'
        className='relative flex min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:thin]'
      >
        {pages.map((page, i) => {
          const name = nameOf(page);
          const shown = page.id === current;
          return (
            <button
              key={page.id}
              type='button'
              role='tab'
              id={`${id}-tab-${i}`}
              data-slot='page-tab'
              data-page={page.id}
              data-state={shown ? 'active' : 'inactive'}
              data-dragged={
                drag?.id === page.id && drag.to !== null ? '' : undefined
              }
              aria-selected={shown}
              aria-controls={props.controls}
              aria-describedby={`${id}-place-${i} ${id}-keys`}
              tabIndex={page.id === stop ? 0 : -1}
              title={name}
              onFocus={() => setFocused(page.id)}
              onKeyDown={e => onKeyDown(e, page.id)}
              onPointerDown={e => onPointerDown(e, page.id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDrag(null)}
              onClick={() => {
                if (dragged.current) {
                  dragged.current = false;
                  return;
                }
                props.onShow(page.id);
              }}
              onDoubleClick={() => {
                if (!readOnly) setRenaming(page.id);
              }}
              onContextMenu={e => {
                e.preventDefault();
                props.onShow(page.id);
                setMenuOpen(true);
              }}
              className={cn(
                'relative flex min-w-[4.5rem] max-w-[12rem] shrink-0 cursor-pointer touch-pan-x items-center border-e border-rule px-3 text-start',
                'text-ui whitespace-nowrap text-ink-soft select-none',
                'transition-[color,background-color] duration-(--lw-duration-state) ease-calm',
                'outline-none hover:text-ink focus-visible:z-10 focus-visible:focus-ring focus-visible:-outline-offset-2',
                'data-[state=active]:bg-ground data-[state=active]:font-semibold data-[state=active]:text-ink',
                'data-[state=active]:shadow-[inset_0_2px_0_var(--lw-ink)]',
                'data-dragged:bg-hand-wash data-dragged:text-ink'
              )}
            >
              <span className='truncate' dir='auto'>
                {name}
              </span>
              <span id={`${id}-place-${i}`} hidden>
                {words.pageTab(i + 1, pages.length)}
              </span>
            </button>
          );
        })}
        {landing !== null ? (
          <span
            aria-hidden='true'
            data-slot='page-landing'
            className='pointer-events-none absolute inset-y-1 w-0.5 -translate-x-1/2 rounded-pill bg-hand rtl:translate-x-1/2'
            style={{ insetInlineStart: landing }}
          />
        ) : null}
      </div>
      <span id={`${id}-keys`} hidden>
        {readOnly ? words.pageTab(at + 1, pages.length) : words.pageKeys}
      </span>
      {readOnly ? null : (
        <Toolbar
          aria-label={words.pages}
          data-slot='page-actions'
          className='min-h-0 shrink-0 gap-0.5 border-s border-b-0 border-rule bg-ground-sunk px-1'
        >
          <BarButton
            label={words.addPage}
            tooltip='above'
            data-action='add-page'
            enabled={!props.full}
            icon={<PlusIcon />}
            className='h-8'
            onClick={props.onAdd}
          />
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <BarButton
                label={words.pageActions(currentName)}
                tooltip='above'
                data-action='page-menu'
                icon={<MoreIcon />}
                className='h-8'
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side='top'
              align='end'
              data-menu='page'
              onCloseAutoFocus={e => {
                // Back to the tab of the page acted on, or to a field for
                // its name, opened once the menu has let the keys go.
                e.preventDefault();
                if (renamingRef.current) setRenaming(current);
                else focusTab(current);
                renamingRef.current = false;
              }}
            >
              <DropdownMenuItem
                data-action='rename-page'
                onSelect={() => {
                  renamingRef.current = true;
                }}
              >
                {words.renamePage}
              </DropdownMenuItem>
              <DropdownMenuItem
                data-action='duplicate-page'
                disabled={props.full}
                onSelect={() => props.onDuplicate(current)}
              >
                {words.duplicatePage}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                data-action='move-page-earlier'
                disabled={at <= 0}
                onSelect={() => props.onMove(current, at - 1)}
              >
                {words.movePageEarlier}
              </DropdownMenuItem>
              <DropdownMenuItem
                data-action='move-page-later'
                disabled={at >= pages.length - 1}
                onSelect={() => props.onMove(current, at + 1)}
              >
                {words.movePageLater}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                data-action='delete-page'
                disabled={pages.length <= 1}
                onSelect={() => props.onDelete(current)}
              >
                {pages.length <= 1 ? words.lastPage : words.deletePage}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </Toolbar>
      )}
      {renaming ? (
        <RenameField
          key={renaming}
          page={pages.find(p => p.id === renaming)}
          nameOf={nameOf}
          tab={tabOf(renaming)}
          strip={list.current}
          onDone={name => {
            const page = renaming;
            setRenaming(null);
            if (name !== null) props.onRename(page, name);
            focusTab(page);
          }}
        />
      ) : null}
      {deleted ? (
        <DeletedLine
          deleted={deleted}
          onUndo={props.onUndoDelete}
          onGone={onDeletedGone}
        />
      ) : null}
      <span role='status' className='sr-only' data-slot='page-said'>
        {props.said}
      </span>
    </div>
  );
}

/** The field a page is renamed in, laid over its tab. Enter or leaving it
 *  keeps the name, Escape keeps the old one. */
function RenameField({
  page,
  nameOf,
  tab,
  strip,
  onDone,
}: {
  page: DiagramPage | undefined;
  nameOf(page: DiagramPage): string;
  tab: HTMLElement | null;
  strip: HTMLElement | null;
  onDone(name: string | null): void;
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const field = React.useRef<HTMLInputElement>(null);
  const done = React.useRef(false);
  const shown = page ? nameOf(page) : '';
  const [value, setValue] = React.useState(page?.name ?? shown);
  React.useLayoutEffect(() => {
    tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    field.current?.focus();
    field.current?.select();
  }, [tab]);
  if (!page) return null;
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  // Over the tab, as wide as it is and a little wider for a short name.
  const box = tab?.getBoundingClientRect();
  const frame = strip?.parentElement?.getBoundingClientRect();
  const place =
    box && frame
      ? {
          left: box.left - frame.left,
          width: Math.max(box.width, 160),
        }
      : { left: 0, width: 160 };
  return (
    <input
      ref={field}
      data-slot='page-name-field'
      aria-label={words.pageNameField(shown)}
      dir='auto'
      maxLength={200}
      value={value}
      onChange={e => setValue(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(value.trim());
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      }}
      onBlur={() => finish(value.trim())}
      className={cn(
        'absolute inset-y-0.5 z-20 rounded-soft border border-hand bg-ground-raised px-2 text-ui text-ink',
        'outline-none shadow-[0_0_0_1px_var(--lw-hand)]'
      )}
      style={{ left: place.left, width: place.width }}
    />
  );
}

/** The line a deleted page leaves above the strip, with Undo. It goes
 *  after `DELETED_PAGE_MS`, counted only while neither the pointer nor
 *  the keys are on it. */
function DeletedLine({
  deleted,
  onUndo,
  onGone,
}: {
  deleted: DeletedPage;
  onUndo(): void;
  onGone(): void;
}): React.JSX.Element {
  const words = useEditorLabels();
  const [held, setHeld] = React.useState(false);
  const gone = React.useRef(onGone);
  gone.current = onGone;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page deleted starts the wait again
  React.useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => gone.current(), DELETED_PAGE_MS);
    return () => clearTimeout(timer);
  }, [held, deleted]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only notes where the pointer is
    <div
      data-slot='page-deleted'
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={cn(
        'absolute end-2 bottom-full z-30 mb-2 flex max-w-[calc(100%-1rem)] items-center gap-3 rounded-soft border border-rule-strong bg-ground-float py-1 ps-3 pe-1 text-ui text-ink float-motion'
      )}
    >
      <span className='truncate' dir='auto'>
        {words.pageDeleted(deleted.name)}
      </span>
      <Button
        size='sm'
        variant='plain'
        data-action='undo-delete-page'
        onClick={onUndo}
      >
        {words.undoDelete}
      </Button>
    </div>
  );
}
