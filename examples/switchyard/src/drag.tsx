import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { actionsFor, tipsAt } from './actions';
import { lanes, track } from './graph';
import type { Commit, History } from './history';

interface Props {
  ref: RefObject<HTMLDivElement | null>;
  history: History;
  after: boolean;
  selected: string;
  dark: boolean;
  children: ReactNode;
  choose: (source: Commit, destination: string) => void;
  feedback: (message: string) => void;
}

const selector = '[data-drawsmith-kind="node"]';
interface Point {
  x: number;
  y: number;
}

interface Box extends Point {
  halfWidth: number;
  halfHeight: number;
}
function boxOf(node: Element, rect: DOMRect): Box {
  const box = (
    node.querySelector('[data-drawsmith-piece="body"]') ?? node
  ).getBoundingClientRect();
  return {
    x: box.left + box.width / 2 - rect.left,
    y: box.top + box.height / 2 - rect.top,
    halfWidth: box.width / 2,
    halfHeight: box.height / 2,
  };
}

interface Connection {
  from: Point;
  to: Point;
  d: string;
  color: string;
}

// A free end follows the pointer. Use the nearer side of the card even
// before the pointer leaves it, and the top or bottom for vertical drags.
export function pointerConnection(
  box: Box,
  to: Point,
  color: string
): Connection {
  const dx = to.x - box.x;
  const dy = to.y - box.y;
  const vertical =
    Math.abs(dy) > box.halfHeight && Math.abs(dx) < box.halfWidth;
  const from = vertical
    ? { x: box.x, y: box.y + Math.sign(dy) * box.halfHeight }
    : { x: box.x + (dx < 0 ? -box.halfWidth : box.halfWidth), y: box.y };
  const x = (from.x + to.x) / 2;
  const y = (from.y + to.y) / 2;
  const curve = vertical
    ? `${from.x} ${y} ${to.x} ${y}`
    : `${x} ${from.y} ${x} ${to.y}`;
  return {
    from,
    to,
    color,
    d: `M${from.x} ${from.y} C${curve} ${to.x} ${to.y}`,
  };
}

// Attach to the edge of each commit. Aligned tips use the free margin
// beside the column so even a long drag leaves the commit text readable.
function connection(a: Box, b: Box, color: string, width: number): Connection {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < a.halfWidth + b.halfWidth + 5) {
    const sign = a.x > width / 2 ? 1 : -1;
    const room = sign > 0 ? width - a.x - a.halfWidth : a.x - a.halfWidth;
    if (room < 24 && Math.abs(dy) > a.halfHeight + b.halfHeight) {
      const from = { x: a.x, y: a.y + Math.sign(dy) * a.halfHeight };
      const to = { x: b.x, y: b.y - Math.sign(dy) * b.halfHeight };
      return { from, to, color, d: `M${from.x} ${from.y} L${to.x} ${to.y}` };
    }
    const from = { x: a.x + sign * a.halfWidth, y: a.y };
    const to = { x: b.x + sign * b.halfWidth, y: b.y };
    const bend = sign * Math.min(85, room, Math.abs(dy) * 0.55);
    return {
      from,
      to,
      color,
      d: `M${from.x} ${from.y} C${from.x + bend} ${from.y} ${to.x + bend} ${to.y} ${to.x} ${to.y}`,
    };
  }
  const from = { x: a.x + Math.sign(dx) * a.halfWidth, y: a.y };
  const to = { x: b.x - Math.sign(dx) * b.halfWidth, y: b.y };
  const mid = (from.x + to.x) / 2;
  return {
    from,
    to,
    color,
    d: `M${from.x} ${from.y} C${mid} ${from.y} ${mid} ${to.y} ${to.x} ${to.y}`,
  };
}

export function DragCanvas({
  ref,
  children,
  history,
  after,
  selected,
  dark,
  choose,
  feedback,
}: Props) {
  const [line, setLine] = useState<Connection | null>(null);
  const suppressClick = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a changed history invalidates all pending drop targets
  useEffect(() => () => stop.current?.(), [history, after]);
  function begin(event: ReactPointerEvent<HTMLDivElement>) {
    suppressClick.current = false;
    if (!event.isPrimary) {
      stop.current?.();
      return;
    }
    if (
      event.shiftKey ||
      event.button !== 0 ||
      after ||
      !(event.target instanceof Element)
    )
      return;
    const node = event.target.closest<SVGElement>(selector);
    if (
      !node ||
      event.target.closest(
        '[data-drawsmith-piece="more"],[data-drawsmith-piece="files"],[data-drawsmith-piece="people"]'
      )
    )
      return;
    const source = history.commits.find(
      c => c.key === node.dataset.drawsmithId
    );
    if (!source) return;
    // Drawsmith tracks the first touch so a second finger can start a
    // pinch. Reserve movement only while this is a single-commit drag.
    if (event.pointerType !== 'touch') event.stopPropagation();
    stop.current?.();
    const surface = event.currentTarget;
    const { clientX, clientY, pointerId } = event;
    const abort = new AbortController();
    const options = { signal: abort.signal, capture: true };
    let dragging = false;
    let target: SVGElement | null = null;
    const targets = new Map<SVGElement, string>();
    const bounds = surface.getBoundingClientRect();
    const start = boxOf(node, bounds);
    const color = track(lanes(history).get(source.id) ?? 0, dark);
    function cleanup() {
      abort.abort();
      stop.current = null;
      if (surface.hasPointerCapture(pointerId))
        surface.releasePointerCapture(pointerId);
      if (!dragging) return;
      suppressClick.current = true;
      delete node?.dataset.origin;
      for (const el of targets.keys()) delete el.dataset.drop;
      setLine(null);
      feedback('');
    }
    stop.current = cleanup;
    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      if (e.pointerType === 'touch' && e.type === 'pointermove')
        e.stopPropagation();
      if (!dragging) {
        if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < 6) return;
        dragging = true;
        surface.setPointerCapture(pointerId);
        node?.setAttribute('data-origin', '');
        for (const el of surface.querySelectorAll<SVGElement>(selector)) {
          const commit = history.commits.find(
            c => c.key === el.dataset.drawsmithId
          );
          if (!commit || !source || source.key === commit.key) continue;
          const destination = tipsAt(history, commit.id).find(
            name => actionsFor(history, source, name).length > 0
          );
          if (destination) {
            targets.set(el, destination);
            el.dataset.drop = 'ready';
          }
        }
      }
      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<SVGElement>(selector);
      if (target) target.dataset.drop = 'ready';
      target = hit && targets.has(hit) ? hit : null;
      if (target) target.dataset.drop = 'over';
      const message = target
        ? `Release to choose an action on ${targets.get(target)}`
        : targets.size
          ? 'Drop on a highlighted branch tip · Esc to cancel'
          : 'No other branch tip accepts this commit';
      feedback(message);
      const pointer = { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
      setLine(
        target
          ? connection(start, boxOf(target, bounds), color, bounds.width)
          : pointerConnection(start, pointer, color)
      );
    }
    window.addEventListener('pointermove', move, options);
    window.addEventListener(
      'pointerup',
      e => {
        if (e.pointerId !== pointerId) return;
        if (dragging) move(e);
        const destination = target && targets.get(target);
        cleanup();
        if (destination) choose(source, destination);
      },
      options
    );
    window.addEventListener('pointercancel', cleanup, options);
    window.addEventListener('blur', cleanup, { signal: abort.signal });
    window.addEventListener(
      'keydown',
      e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cleanup();
        }
      },
      options
    );
  }
  return (
    <div
      ref={ref}
      onClickCapture={event => {
        if (suppressClick.current && event.detail) {
          event.stopPropagation();
          event.preventDefault();
        }
      }}
      className='drawing'
      data-preview={after}
      data-trace={!!selected}
      data-dragging={!!line}
      onPointerDownCapture={begin}
    >
      {children}
      {line && (
        <svg
          aria-hidden='true'
          className='tether'
          width='100%'
          height='100%'
          style={{ color: line.color }}
        >
          <path d={line.d} fill='none' stroke='var(--canvas)' strokeWidth='6' />
          <path
            d={line.d}
            fill='none'
            stroke='currentColor'
            strokeWidth='2.5'
            strokeLinecap='round'
            strokeDasharray='6 6'
          />
          {[line.from, line.to].map((p, i) => (
            <circle
              key={i === 0 ? 'from' : 'to'}
              cx={p.x}
              cy={p.y}
              r={i === 0 ? 5 : 7}
              fill='var(--canvas)'
              stroke='currentColor'
              strokeWidth='3'
            />
          ))}
        </svg>
      )}
    </div>
  );
}
