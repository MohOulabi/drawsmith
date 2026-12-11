'use client';

import {
  type DiagramEdge,
  type DiagramGroup,
  type DiagramNode,
  type Id,
  isUsableLink,
} from '@drawsmith/core';
import { lookup } from '@drawsmith/core/edit';
import {
  useAnchor,
  useEditorSession,
  useKeymap,
  useLabels,
  usePointerType,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { useRead } from '@/components/editor/fields';
import { FLOATING_ACTION, useFloatingPart } from '@/components/editor/floating';
import { useEditorLabels } from '@/components/editor/labels';
import { usePages } from '@/components/editor/pages';
import { usePortalContainer } from '@/components/ui/portal-container';
import { cn } from '@/lib/utils';

/** An element a card is about, with its kind. */
export type CardElement =
  | { readonly kind: 'node'; readonly element: DiagramNode }
  | { readonly kind: 'edge'; readonly element: DiagramEdge }
  | { readonly kind: 'group'; readonly element: DiagramGroup };

/** How long the pointer rests on an element, or focus stays on one the
 *  keyboard reached, before its card appears, in milliseconds. */
export const CARD_DELAY = 500;

/** How long a card stays after the pointer leaves its element, so the
 *  pointer can travel into it. */
const LEAVE_GRACE = 250;

/** Screen pixels between the element and its card: past the connection
 *  points a hovered node shows 20 px outside it, so the card never covers
 *  one. */
const CARD_GAP = 32;

/** Below this size on screen, in pixels across its smaller side, an
 *  element gets no card: it is where the far drawing merges nodes into
 *  one shape (5 px), and elements are too small to tell apart. */
export const CARD_SMALLEST = 5;

/** What `HoverCard` takes. */
export interface HoverCardProps {
  /** What the card shows for an element. Absent: its name, its kind and,
   *  for one that has a link, the link. */
  render?: (card: CardElement) => React.ReactNode;
  /** The delay before it appears, in milliseconds. Default `CARD_DELAY`. */
  delay?: number;
  className?: string;
}

/** The name an element is shown by. */
function nameOf(
  card: CardElement,
  doc: { nodes: readonly DiagramNode[] },
  lineName: (from: string, to: string) => string
): string {
  if (card.kind === 'node') return card.element.label || card.element.id;
  if (card.kind === 'group')
    return card.element.label || card.element.name || card.element.id;
  const named = (id: Id) =>
    doc.nodes.find(n => n.id === id)?.label || String(id);
  return (
    card.element.label ||
    lineName(named(card.element.from), named(card.element.to))
  );
}

/** The card's own contents: the name, the kind, and a link that can be
 *  followed. */
function DefaultCard({ card }: { card: CardElement }): React.JSX.Element {
  const words = useEditorLabels();
  const labels = useLabels();
  const doc = useRead(s => s.doc);
  const name = nameOf(card, doc, labels.lineName);
  const kind =
    card.kind === 'node'
      ? words.kindLine('node', labels.shape(card.element.shape ?? 'rect'))
      : card.kind === 'edge'
        ? words.kindLine('edge')
        : words.kindLine(card.element.frame === false ? 'group' : 'frame');
  const link = (card.element as { link?: string }).link;
  const pages = usePages();
  const linked = link && pages ? pages.linkedPage(link) : undefined;
  return (
    <>
      <p data-slot='hover-card-kind' className='text-key text-ink-soft'>
        {kind}
      </p>
      <p
        data-slot='hover-card-name'
        dir='auto'
        className='font-semibold text-ink break-words whitespace-pre-line'
      >
        {name}
      </p>
      {link && isUsableLink(link) ? (
        <a
          data-slot='hover-card-link'
          href={link}
          // A link to a page of the file shows that page in place.
          {...(linked
            ? {
                onClick: (e: React.MouseEvent) => {
                  if (pages?.follow(link)) e.preventDefault();
                },
              }
            : { target: '_blank', rel: 'noopener noreferrer' })}
          dir='ltr'
          className='truncate text-meta text-hand-ink underline underline-offset-2 outline-none focus-visible:focus-ring'
        >
          {linked && pages ? pages.nameOf(linked) : link}
        </a>
      ) : null}
    </>
  );
}

/** The element under the pointer and the one the keyboard reached, as the
 *  canvas's overlay has them. */
function useCandidates(): { pointer: Id | null; keyboard: Id | null } {
  const session = useEditorSession();
  const subscribe = React.useCallback(
    (fn: () => void) => session?.subscribe(fn) ?? (() => {}),
    [session]
  );
  const pointer = React.useSyncExternalStore(
    subscribe,
    () => session?.getOverlay().hover?.id ?? null,
    () => null
  );
  const keyboard = React.useSyncExternalStore(
    subscribe,
    () => session?.getOverlay().focus?.id ?? null,
    () => null
  );
  return { pointer, keyboard };
}

/**
 * A small card that appears beside an element after the pointer rests on
 * it for `delay`, or after focus has stayed as long on an element the
 * keyboard walk reached, showing what `render` gives for it (by default
 * its name, its kind and its link). It follows the view through
 * `useAnchor`, stays inside the canvas, and goes when the pointer leaves
 * the element (it may travel into the card first, to follow a link), when
 * a press starts or on Escape. It never takes the pointer from the
 * element beneath: it sits beside the element, not over it. A finger gets
 * no card, and neither does an element drawn too small to tell apart
 * (`CARD_SMALLEST`). The shell's `focusFloating` key (Alt+F10) reaches it
 * from the canvas, after the selection bar; Escape gives focus back. It
 * works in a read-only editor, and appears with an opacity change only,
 * none under reduced motion.
 */
export function HoverCard({
  render,
  delay = CARD_DELAY,
  className,
}: HoverCardProps): React.JSX.Element | null {
  const words = useEditorLabels();
  const session = useEditorSession();
  const container = usePortalContainer();
  const finger = usePointerType() === 'touch';
  const { keymap } = useKeymap();
  const { pointer, keyboard } = useCandidates();
  const want = finger ? keyboard : (pointer ?? keyboard);
  const wanted = React.useRef(want);
  wanted.current = want;
  const [shown, setShown] = React.useState<Id | null>(null);
  const inside = React.useRef(false);
  // An element a press dismissed gets no card again until the pointer or
  // focus moves to another.
  const dismissed = React.useRef<Id | null>(null);
  const element = React.useRef<HTMLDivElement | null>(null);

  // The card follows `want`: a new element after the delay, none after a
  // short grace that the pointer may spend travelling into the card.
  React.useEffect(() => {
    if (want !== dismissed.current) dismissed.current = null;
    if (want === shown) return;
    if (want === null) {
      if (shown === null) return;
      const t = setTimeout(() => {
        if (!inside.current) setShown(null);
      }, LEAVE_GRACE);
      return () => clearTimeout(t);
    }
    if (dismissed.current === want) return;
    const t = setTimeout(() => {
      // Too small on screen to tell apart: no card.
      const g = session?.getGeometry();
      const box =
        g?.nodes.find(n => n.id === want) ?? g?.groups.find(b => b.id === want);
      const zoom = session?.viewport.get().zoom ?? 1;
      if (box && Math.min(box.w, box.h) * zoom < CARD_SMALLEST) return;
      setShown(want);
    }, delay);
    return () => clearTimeout(t);
  }, [want, shown, delay, session]);

  // A press anywhere but in the card, or Escape, dismisses it.
  React.useEffect(() => {
    if (shown === null) return;
    const press = (e: PointerEvent) => {
      if (e.target instanceof Node && element.current?.contains(e.target))
        return;
      dismissed.current = shown;
      setShown(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // The card's own Escape gives focus back as well.
      if (e.target instanceof Node && element.current?.contains(e.target))
        return;
      dismissed.current = shown;
      setShown(null);
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [shown]);

  const found = useRead(s =>
    shown === null ? undefined : lookup(s.doc, shown)
  );
  const card: CardElement | null = found
    ? ({ kind: found.kind, element: found.el } as CardElement)
    : null;
  const anchor = useAnchor({
    by: card ? { id: card.element.id } : null,
    side: 'bottom',
    gap: CARD_GAP,
    hideWhileEditing: true,
  });
  const ref = React.useCallback(
    (el: HTMLDivElement | null) => {
      element.current = el;
      anchor.ref(el);
    },
    [anchor.ref]
  );
  const visible = anchor.side !== null && card !== null;
  const host = useFloatingPart({
    order: 1,
    element: () => (visible ? element.current : null),
    focus: () => {
      const el = element.current?.querySelector<HTMLElement>(
        '[data-slot=hover-card]'
      );
      if (!visible || !el) return false;
      el.focus();
      return true;
    },
  });
  const name = card
    ? card.kind === 'node'
      ? card.element.label || card.element.id
      : card.kind === 'group'
        ? card.element.label || card.element.name || card.element.id
        : card.element.label || card.element.id
    : '';
  const out = (
    <div
      ref={ref}
      data-slot='hover-card-anchor'
      className='pointer-events-none z-30'
    >
      {visible && card ? (
        <div
          data-slot='hover-card'
          data-kind={card.kind}
          data-id={card.element.id}
          role='dialog'
          aria-modal='false'
          aria-label={words.elementCard(name)}
          tabIndex={-1}
          className={cn(
            'pointer-events-auto grid max-w-[280px] min-w-[160px] gap-1 rounded-soft border border-rule-strong bg-ground-float px-3 py-2.5 text-ui text-ink outline-none focus-visible:focus-ring',
            '[animation:lw-fade-in_var(--lw-duration-in)_var(--lw-ease)] motion-reduce:animate-none',
            className
          )}
          onPointerEnter={() => {
            inside.current = true;
          }}
          onPointerLeave={() => {
            inside.current = false;
            setTimeout(() => {
              if (!inside.current)
                setShown(was => (was === wanted.current ? was : null));
            }, LEAVE_GRACE);
          }}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              dismissed.current = shown;
              setShown(null);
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
          {render ? render(card) : <DefaultCard card={card} />}
        </div>
      ) : null}
    </div>
  );
  return container ? createPortal(out, container) : out;
}
