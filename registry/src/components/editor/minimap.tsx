'use client';

import type { Geometry } from '@drawsmith/core';
import { backdropIds } from '@drawsmith/core/document';
import {
  useDiagramStore,
  useEditorSession,
  useViewport,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { useEditorLabels } from '@/components/editor/labels';
import { CloseIcon } from '@/components/icons/close';
import { MinimapIcon } from '@/components/icons/minimap';
import { cn } from '@/lib/utils';

/** Room round the drawing inside the picture, in pixels. */
const PADDING = 10;
/** How far an arrow key pans, as a part of what is in view; with Shift,
 *  half a view. */
const STEP = 0.1;
const FAR_STEP = 0.5;

/** How canvas units map to the picture's pixels. */
interface Mapping {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** The mapping that fits `bounds` in a picture `width` by `height`. */
export function fitMapping(
  bounds: { x: number; y: number; w: number; h: number } | null,
  width: number,
  height: number
): Mapping {
  if (!bounds || bounds.w <= 0 || bounds.h <= 0)
    return { scale: 1, x: width / 2, y: height / 2 };
  const scale = Math.min(
    (width - 2 * PADDING) / bounds.w,
    (height - 2 * PADDING) / bounds.h
  );
  return {
    scale,
    x: (width - bounds.w * scale) / 2 - bounds.x * scale,
    y: (height - bounds.h * scale) / 2 - bounds.y * scale,
  };
}

/** The colours the picture is drawn in, read from the tokens in force on
 *  its element, so it follows the theme. */
/** The colours the picture is drawn in. */
export interface Colors {
  node: string;
  nodeFill: string;
  frame: string;
  edge: string;
}

function readColors(probe: HTMLElement): Colors {
  const read = (token: string) => {
    probe.style.color = `var(${token})`;
    return getComputedStyle(probe).color;
  };
  return {
    node: read('--lw-ink-soft'),
    nodeFill: read('--lw-ground-sunk'),
    frame: read('--lw-rule-strong'),
    edge: read('--lw-rule-strong'),
  };
}

/** Calls `onChange` when the theme may have changed: a class, a
 *  `data-theme` or a style on an ancestor, or the reader's setting. */
function watchTheme(element: Element, onChange: () => void): () => void {
  const watch = new MutationObserver(onChange);
  for (let el = element.parentElement; el; el = el.parentElement)
    watch.observe(el, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'data-drawsmith-mode', 'style'],
    });
  const query =
    typeof matchMedia === 'function'
      ? matchMedia('(prefers-color-scheme: dark)')
      : null;
  query?.addEventListener('change', onChange);
  return () => {
    watch.disconnect();
    query?.removeEventListener('change', onChange);
  };
}

/** Draws `g` into a 2D context: backdrops as filled boxes beneath
 *  everything, frames as hairlines, edges as faint lines, nodes as small
 *  filled boxes (a turned node turned), each kind as one path, so lines
 *  show over backdrops as they do on the canvas. */
export function drawGeometry(
  ctx: CanvasRenderingContext2D,
  g: Geometry,
  backdrops: ReadonlySet<string>,
  m: Mapping,
  colors: Colors,
  ratio: number,
  width: number,
  height: number
): void {
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(
    m.scale * ratio,
    0,
    0,
    m.scale * ratio,
    m.x * ratio,
    m.y * ratio
  );
  const hair = 1 / m.scale;
  const boxes = (behind: boolean): void => {
    ctx.beginPath();
    for (const b of g.nodes) {
      if (backdrops.has(b.id) !== behind) continue;
      if (!b.angle) {
        ctx.rect(b.x, b.y, b.w, b.h);
        continue;
      }
      // A turned node by its four turned corners: its box added to the
      // path under its turn about its middle, then the picture's mapping
      // again for what follows.
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate((b.angle * Math.PI) / 180);
      ctx.rect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.setTransform(
        m.scale * ratio,
        0,
        0,
        m.scale * ratio,
        m.x * ratio,
        m.y * ratio
      );
    }
    ctx.fillStyle = colors.nodeFill;
    ctx.fill();
    ctx.lineWidth = hair;
    ctx.strokeStyle = colors.node;
    ctx.stroke();
  };
  if (backdrops.size > 0) boxes(true);
  if (g.groups.length) {
    ctx.beginPath();
    for (const b of g.groups) ctx.rect(b.x, b.y, b.w, b.h);
    ctx.lineWidth = hair;
    ctx.strokeStyle = colors.frame;
    ctx.stroke();
  }
  if (g.edges.length) {
    ctx.beginPath();
    for (const e of g.edges) {
      const [first, ...rest] = e.points;
      if (!first) continue;
      ctx.moveTo(first.x, first.y);
      for (const p of rest) ctx.lineTo(p.x, p.y);
    }
    ctx.lineWidth = hair;
    ctx.strokeStyle = colors.edge;
    ctx.stroke();
  }
  boxes(false);
}

/** What `Minimap` takes. */
export interface MinimapProps
  extends Omit<React.ComponentProps<'div'>, 'children'> {
  /** Whether the picture shows. Absent: it keeps its own state, shown to
   *  begin with. */
  open?: boolean;
  /** Told when its button shows or hides it. */
  onOpenChange?: (open: boolean) => void;
  /** The picture's size in pixels. Default 188 by 92. */
  width?: number;
  height?: number;
}

/**
 * The minimap, for the canvas's far corner: the whole diagram small,
 * drawn on a canvas from the geometry the editor laid out, again only
 * when that geometry changes and at most once a frame, in the theme's
 * colours. The part in view is outlined in the hand's colour and follows
 * the view outside React, so panning renders nothing. A press moves the
 * view there and a drag pans with it; with focus, the arrow keys pan (with
 * Shift, by half a view). Its button hides it and shows it again.
 */
export function Minimap({
  open: given,
  onOpenChange,
  width = 188,
  height = 92,
  className,
  ...props
}: MinimapProps): React.JSX.Element {
  const words = useEditorLabels();
  const editor = useEditorSession();
  const store = useDiagramStore();
  const view = useViewport();
  const [own, setOwn] = React.useState(true);
  const open = given ?? own;
  const id = React.useId();
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const frame = React.useRef<HTMLDivElement>(null);
  const probe = React.useRef<HTMLSpanElement>(null);
  const mapping = React.useRef<Mapping>(fitMapping(null, width, height));
  const dragging = React.useRef<number | null>(null);

  /** Puts the outline of the view where the view is. */
  const placeFrame = React.useCallback(() => {
    const el = frame.current;
    const now = view.get();
    if (!el) return;
    if (!now) {
      el.style.visibility = 'hidden';
      return;
    }
    const m = mapping.current;
    const r = now.visible;
    // Held to the picture, so a view larger than the diagram still shows
    // its edges.
    const x0 = Math.max(0, r.x * m.scale + m.x);
    const y0 = Math.max(0, r.y * m.scale + m.y);
    const x1 = Math.min(width, (r.x + r.w) * m.scale + m.x);
    const y1 = Math.min(height, (r.y + r.h) * m.scale + m.y);
    el.style.visibility = x1 > x0 && y1 > y0 ? '' : 'hidden';
    el.style.transform = `translate(${x0}px, ${y0}px)`;
    el.style.width = `${Math.max(0, x1 - x0)}px`;
    el.style.height = `${Math.max(0, y1 - y0)}px`;
  }, [view, width, height]);

  // The picture: drawn from the geometry whenever it changes, at most once
  // a frame, and again when the theme does.
  React.useEffect(() => {
    const el = canvas.current;
    if (!open || !editor || !el) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.round(width * ratio);
    el.height = Math.round(height * ratio);
    const ctx = el.getContext('2d');
    let colors = probe.current ? readColors(probe.current) : null;
    let drawn: Geometry | null = null;
    let pending = 0;
    const draw = () => {
      pending = 0;
      const g = editor.getGeometry();
      drawn = g;
      mapping.current = fitMapping(g?.bounds ?? null, width, height);
      placeFrame();
      if (!ctx || !colors) return;
      if (!g) {
        ctx.clearRect(0, 0, el.width, el.height);
        return;
      }
      drawGeometry(
        ctx,
        g,
        backdropIds(store.getState().doc),
        mapping.current,
        colors,
        ratio,
        width,
        height
      );
    };
    const later = () => {
      if (!pending) pending = requestAnimationFrame(draw);
    };
    const offEditor = editor.subscribe(() => {
      if (editor.getGeometry() !== drawn) later();
    });
    const offTheme = watchTheme(el, () => {
      if (probe.current) colors = readColors(probe.current);
      later();
    });
    draw();
    return () => {
      offEditor();
      offTheme();
      if (pending) cancelAnimationFrame(pending);
    };
  }, [open, editor, store, width, height, placeFrame]);

  // The outline follows the view outside React.
  React.useLayoutEffect(() => {
    if (!open) return;
    placeFrame();
    return view.subscribe(placeFrame);
  }, [open, view, placeFrame]);

  /** The canvas point under a pointer on the picture. */
  const pointAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const m = mapping.current;
    return {
      x: (e.clientX - r.left - m.x) / m.scale,
      y: (e.clientY - r.top - m.y) / m.scale,
    };
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const now = view.get();
    if (!now || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? FAR_STEP : STEP;
    const r = now.visible;
    // Arrows move the view as they read on the picture, which is drawn
    // as the canvas is, whatever the page's direction.
    const dx = { ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? 0;
    const dy = { ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0;
    if (!dx && !dy) return;
    e.preventDefault();
    view.panTo(
      r.x + r.w / 2 + dx * step * r.w,
      r.y + r.h / 2 + dy * step * r.h
    );
  };

  const toggle = () => {
    setOwn(!open);
    onOpenChange?.(!open);
  };

  if (!open)
    return (
      <div
        data-slot='minimap'
        data-state='closed'
        data-open='false'
        className={className}
        {...props}
      >
        <button
          type='button'
          data-slot='minimap-toggle'
          data-action='show-minimap'
          aria-label={words.showMinimap}
          title={words.showMinimap}
          aria-expanded={false}
          className='grid size-9 cursor-pointer place-items-center rounded-soft border border-rule-strong bg-ground-raised text-ink outline-none hover:text-hand-ink focus-visible:focus-ring'
          onClick={toggle}
        >
          <MinimapIcon size={18} />
        </button>
      </div>
    );

  return (
    <div
      data-slot='minimap'
      data-state='open'
      data-open='true'
      className={cn(
        'relative overflow-hidden rounded-soft border border-rule-strong bg-ground-raised',
        className
      )}
      {...props}
    >
      <div
        id={`${id}-view`}
        data-slot='minimap-view'
        // An application takes the arrow keys while it has focus.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: see above
        tabIndex={0}
        role='application'
        aria-label={words.minimap}
        aria-roledescription={words.minimapRole}
        aria-describedby={`${id}-hint`}
        className='relative cursor-pointer touch-none outline-none focus-visible:focus-ring-inset'
        style={{ width, height }}
        onKeyDown={onKeyDown}
        onPointerDown={e => {
          if (e.button !== 0) return;
          dragging.current = e.pointerId;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          const p = pointAt(e);
          view.panTo(p.x, p.y);
        }}
        onPointerMove={e => {
          if (dragging.current !== e.pointerId) return;
          const p = pointAt(e);
          view.panTo(p.x, p.y);
        }}
        onPointerUp={e => {
          if (dragging.current === e.pointerId) dragging.current = null;
        }}
        onPointerCancel={() => {
          dragging.current = null;
        }}
      >
        <canvas ref={canvas} className='block' style={{ width, height }} />
        <div
          ref={frame}
          data-slot='minimap-frame'
          aria-hidden='true'
          className='pointer-events-none absolute top-0 left-0 box-border border-[1.5px] border-hand'
          style={{ visibility: 'hidden' }}
        />
        <span ref={probe} hidden />
      </div>
      <span id={`${id}-hint`} hidden>
        {words.minimapHint}
      </span>
      <button
        type='button'
        data-slot='minimap-toggle'
        data-action='hide-minimap'
        aria-label={words.hideMinimap}
        title={words.hideMinimap}
        aria-expanded={true}
        aria-controls={`${id}-view`}
        className='absolute end-1 top-1 grid size-6 cursor-pointer place-items-center rounded-soft bg-ground-raised text-ink-soft outline-none hover:text-hand-ink focus-visible:focus-ring'
        onClick={toggle}
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
}
