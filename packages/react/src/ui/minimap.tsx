/* A small picture of the whole diagram with the part in view marked. The
   picture is drawn on a <canvas> from the session's geometry (the boxes of
   nodes and frames), again only when the geometry changes and at most once
   a frame; the mark follows the view through `useViewport().subscribe`,
   moved by a style outside React, so panning the canvas renders nothing.
   A press centres the view there, a drag pans it with the pointer, and the
   arrow keys pan it. */

import { useEditorSession, useViewport } from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { UiIcon } from './icons';
import { useUiLabels } from './labels';
import { classOf, dataOf, type PartClassName } from './parts';

/** The state of the minimap, for `className` and `data-*`. */
export interface MinimapState {
  /** Whether the picture shows, rather than only its button. */
  readonly open: boolean;
}

/** Props of `Minimap`. */
export interface MinimapProps {
  /** Whether the picture shows. Absent: it keeps its own state, open to
   *  begin with. */
  open?: boolean;
  /** Told when its button opens or closes it. */
  onOpenChange?: (open: boolean) => void;
  /** The picture's size in pixels. Default 200 by 140. */
  width?: number;
  height?: number;
  /** The accessible name. Absent: the kit's `minimap` label. */
  label?: string;
  className?: PartClassName<MinimapState>;
  style?: CSSProperties;
}

/** Room round the drawing inside the picture, in pixels. */
const PADDING = 8;
/** How far an arrow key pans, as a part of what is in view; Shift pans
 *  half a view. */
const STEP = 0.1;
const FAR_STEP = 0.5;

/** How canvas units map to the picture's pixels. */
interface Mapping {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** The mapping that fits `bounds` in a picture of `w` by `h`. */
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

/** Colours the picture is drawn with, read from the `--drawsmith-*` tokens in
 *  force on its element. */
interface Colors {
  node: string;
  frame: string;
}

function readColors(probe: HTMLElement): Colors {
  const read = (token: string) => {
    probe.style.color = `var(${token})`;
    return getComputedStyle(probe).color;
  };
  return { node: read('--drawsmith-muted'), frame: read('--drawsmith-ink') };
}

/** Calls `onChange` when the page's theme may have changed: a class,
 *  `data-theme` or style on the root or the part's own ancestors, or the
 *  reader's light or dark setting. */
function watchTheme(element: Element, onChange: () => void): () => void {
  const watch = new MutationObserver(onChange);
  for (
    let el: Element | null = element.parentElement;
    el;
    el = el.parentElement
  )
    watch.observe(el, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style'],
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

/**
 * A minimap of the canvas under the same `EditorRoot`, for a corner: the whole
 * diagram small, with the part in view outlined. A press on it centres
 * the view there, a drag pans with the pointer (by touch too), and the
 * arrow keys pan while it has focus. Its button collapses it.
 */
export function Minimap(props: MinimapProps): ReactElement {
  const words = useUiLabels();
  const editor = useEditorSession();
  const view = useViewport();
  const [own, setOwn] = useState(true);
  const open = props.open ?? own;
  const width = props.width ?? 200;
  const height = props.height ?? 140;
  const id = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const mapping = useRef<Mapping>(fitMapping(null, width, height));
  const dragging = useRef<number | null>(null);
  const state: MinimapState = { open };

  /** Puts the outline of the view where the view is. */
  const placeFrame = useCallback(() => {
    const el = frame.current;
    const now = view.get();
    if (!el) return;
    if (!now) {
      el.style.visibility = 'hidden';
      return;
    }
    const m = mapping.current;
    const r = now.visible;
    el.style.visibility = '';
    el.style.transform = `translate(${r.x * m.scale + m.x}px, ${r.y * m.scale + m.y}px)`;
    el.style.width = `${r.w * m.scale}px`;
    el.style.height = `${r.h * m.scale}px`;
  }, [view]);

  // The picture: drawn from the geometry whenever it changes, at most
  // once a frame, and again when the theme does.
  useEffect(() => {
    const el = canvas.current;
    if (!open || !editor || !el) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.round(width * ratio);
    el.height = Math.round(height * ratio);
    const ctx = el.getContext('2d');
    let colors = probe.current ? readColors(probe.current) : null;
    let drawn: unknown = null;
    let pending = 0;
    const draw = () => {
      pending = 0;
      const g = editor.getGeometry();
      drawn = g;
      mapping.current = fitMapping(g?.bounds ?? null, width, height);
      placeFrame();
      if (!ctx || !g || !colors) return;
      const m = mapping.current;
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
      const groups = g.groups ?? [];
      if (groups.length) {
        ctx.beginPath();
        for (const b of groups) ctx.rect(b.x, b.y, b.w, b.h);
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1 / m.scale;
        ctx.strokeStyle = colors.frame;
        ctx.stroke();
      }
      ctx.beginPath();
      for (const b of g.nodes) ctx.rect(b.x, b.y, b.w, b.h);
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = colors.node;
      ctx.fill();
      ctx.globalAlpha = 1;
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
  }, [open, editor, width, height, placeFrame]);

  // The outline follows the view outside React.
  useLayoutEffect(() => {
    if (!open) return;
    placeFrame();
    return view.subscribe(placeFrame);
  }, [open, view, placeFrame]);

  /** The canvas point under a pointer on the picture. */
  const pointAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const m = mapping.current;
    return {
      x: (e.clientX - r.left - m.x) / m.scale,
      y: (e.clientY - r.top - m.y) / m.scale,
    };
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const now = view.get();
    if (!now || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? FAR_STEP : STEP;
    const r = now.visible;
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
    props.onOpenChange?.(!open);
  };

  return (
    <div
      className={classOf('drawsmith-ui-minimap', props.className, state)}
      {...dataOf(state)}
      style={props.style}
    >
      {open ? (
        <div className='drawsmith-ui-minimap-panel' id={`${id}-panel`}>
          <div
            className='drawsmith-ui-minimap-view'
            // biome-ignore lint/a11y/noNoninteractiveTabindex: an application takes the arrow keys while it has focus
            tabIndex={0}
            role='application'
            aria-label={props.label ?? words.minimap}
            aria-roledescription={words.minimapRole}
            aria-describedby={`${id}-hint`}
            style={{
              position: 'relative',
              overflow: 'hidden',
              width,
              height,
              touchAction: 'none',
            }}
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
            <canvas ref={canvas} style={{ display: 'block', width, height }} />
            <div
              ref={frame}
              className='drawsmith-ui-minimap-frame'
              aria-hidden='true'
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                boxSizing: 'border-box',
                pointerEvents: 'none',
                borderWidth: 2,
                borderStyle: 'solid',
                visibility: 'hidden',
              }}
            />
            <span ref={probe} hidden />
          </div>
          <span id={`${id}-hint`} hidden>
            {words.minimapHint}
          </span>
        </div>
      ) : null}
      <button
        type='button'
        className='drawsmith-ui-button drawsmith-ui-minimap-toggle'
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        aria-label={open ? words.hideMinimap : words.showMinimap}
        onClick={toggle}
      >
        <UiIcon name='map' />
      </button>
    </div>
  );
}
