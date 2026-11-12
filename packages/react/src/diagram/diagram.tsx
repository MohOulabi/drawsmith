import type {
  DiagramEdge,
  DiagramNode,
  Id,
  Rect as SceneRect,
} from '@drawsmith/core';
import {
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import {
  createViewport,
  type Rect,
  type Viewport,
  type ViewportController,
  type ViewportMode,
} from '../editor/viewport';
import type { DiagramEmpty, DiagramError, DiagramUnsupported } from './draw';
import { SCENE_STYLE, SceneItems } from './scene';
import { StateView } from './states';
import { type DiagramTheme, useThemeAttribute } from './theme';
import {
  type DiagramSceneOptions,
  type DiagramState,
  useDiagramScene,
} from './use-diagram-scene';

/** What a host can do to a diagram's view, through `ref`. Every method does
 *  nothing while no diagram is shown, or when `interactive` is false. */
export interface DiagramHandle {
  /** Shows the whole diagram, never larger than its natural size. */
  fit(): void;
  zoomIn(): void;
  zoomOut(): void;
  /** Zooms about the centre; 1 is the natural size. */
  zoomTo(zoom: number): void;
  /** Back to the view the diagram opened with. That view is the fitted
   *  one, so this does exactly what `fit()` does; it is kept as its own
   *  name for hosts whose reset button means "as it was". */
  reset(): void;
  /** The current view, or null when none is shown. */
  getViewport(): Viewport | null;
}

/** Props of `Diagram`. */
export interface DiagramProps extends DiagramSceneOptions {
  /** `embedded` (default): the page keeps scrolling over a diagram that has
   *  nowhere to move. `full-page`: the diagram takes every wheel gesture,
   *  for a canvas that fills the window. */
  mode?: ViewportMode;
  /** False for a still picture: no pan, no zoom, no focus. Default true. */
  interactive?: boolean;
  /** The diagram's own colours: `light`, `dark` or `auto` (the reader's
   *  system setting). Absent: the page's, from `theme.css`. */
  theme?: DiagramTheme;
  /** Classes for the root element. A height given here (or in `style`)
   *  makes the diagram fill that box; without one it takes its own height
   *  at the width it has, never drawn larger than its natural size. */
  className?: string;
  style?: CSSProperties;
  /** The accessible name. Absent: the kind of diagram (`Flowchart`). */
  title?: string;
  /** A node was clicked (not panned), with the document's node. */
  onNodeClick?: (id: Id, node: DiagramNode, event: MouseEvent) => void;
  /** An edge or its label was clicked, with the document's edge. */
  onEdgeClick?: (id: Id, edge: DiagramEdge, event: MouseEvent) => void;
  /** Called with every new state: warnings, notes, status. */
  onStateChange?: (state: DiagramState) => void;
  /** Called at most once a frame while the view moves. */
  onViewportChange?: (view: Viewport) => void;
  /** Replace what is shown before the first drawing is ready. */
  renderLoading?: () => ReactNode;
  /** Replace what is shown for a Mermaid type that cannot be drawn yet;
   *  the state carries the type and the cleaned Mermaid source. */
  renderUnsupported?: (state: DiagramUnsupported) => ReactNode;
  /** Replace what is shown when there is nothing to draw. */
  renderEmpty?: (state: DiagramEmpty) => ReactNode;
  /** Replace what is shown when the input cannot be drawn. */
  renderError?: (state: DiagramError) => ReactNode;
  ref?: Ref<DiagramHandle>;
}

const ZOOM_STEP = 1.25;

function toRect(r: SceneRect): Rect {
  return { x: r.x, y: r.y, width: r.w, height: r.h };
}

function transformOf(v: Viewport): string {
  return `translate(${v.x} ${v.y}) scale(${v.zoom})`;
}

/**
 * Draws Mermaid text or a Drawsmith document, with pan, zoom and fit.
 *
 *   <Diagram source={text} />
 *
 * It needs `@drawsmith/core/theme.css` for its colours and
 * `@drawsmith/core/fonts.css` for the fonts its labels are measured with.
 * Bad input never throws: it shows a quiet state, which a host can replace.
 */
export function Diagram(props: DiagramProps): ReactElement {
  const {
    mode = 'embedded',
    interactive = true,
    theme,
    className,
    style,
    title,
    onNodeClick,
    onEdgeClick,
    ref,
  } = props;
  const state = useDiagramScene(props);
  const themeAttr = useThemeAttribute(theme);
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const viewport = useRef<ViewportController | null>(null);

  // Callbacks are read through a ref, so a host passing new functions on
  // every render does not rebuild the viewport.
  const callbacks = useRef(props);
  callbacks.current = props;

  const ready = state.status === 'ready' ? state : null;
  const scene = ready?.scene ?? null;
  const live = ready !== null && interactive;

  const elements = useMemo(() => {
    const nodes = new Map<Id, DiagramNode>();
    const edges = new Map<Id, DiagramEdge>();
    const links = new Map<Id, string>();
    for (const n of ready?.doc.nodes ?? []) {
      nodes.set(n.id, n);
      if (n.link) links.set(n.id, n.link);
    }
    for (const e of ready?.doc.edges ?? []) edges.set(e.id, e);
    return { nodes, edges, links };
  }, [ready?.doc]);

  const apply = (v: Viewport): void => {
    groupRef.current?.setAttribute('transform', transformOf(v));
    callbacks.current.onViewportChange?.(v);
  };

  // The viewport lives as long as the drawing's <svg>. Layout effects, so
  // the first frame the reader sees is already fitted.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scene is read once, at creation; later scenes go through setBounds below
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!live || !svg || !scene) return;
    // The scene's viewBox already has the canvas padding around the drawing.
    const vp = createViewport(svg, {
      mode,
      padding: 0,
      bounds: toRect(scene.viewBox),
    });
    viewport.current = vp;
    apply(vp.get());
    const off = vp.subscribe(apply);
    return () => {
      off();
      vp.destroy();
      viewport.current = null;
    };
  }, [live, mode]);

  // A new drawing of the same diagram: a fitted view fits it, a view the
  // reader moved stays where it is.
  // biome-ignore lint/correctness/useExhaustiveDependencies: apply only touches refs
  useLayoutEffect(() => {
    const vp = viewport.current;
    if (!vp || !scene) return;
    vp.setBounds(toRect(scene.viewBox));
    apply(vp.get());
  }, [scene]);

  useEffect(() => {
    callbacks.current.onStateChange?.(state);
  }, [state]);

  useImperativeHandle(
    ref,
    (): DiagramHandle => ({
      fit: () => viewport.current?.fit({ animate: true }),
      zoomIn: () => viewport.current?.zoomBy(ZOOM_STEP, { animate: true }),
      zoomOut: () => viewport.current?.zoomBy(1 / ZOOM_STEP, { animate: true }),
      zoomTo: zoom => viewport.current?.zoomTo(zoom, { animate: true }),
      reset: () => viewport.current?.fit({ animate: true }),
      getViewport: () => viewport.current?.get() ?? null,
    }),
    []
  );

  /** One listener for every node and edge: the item's `<g>` says what it
   *  draws. A pan never gets here, because the viewport swallows the click
   *  that ends one. */
  const onClick = (event: MouseEvent<SVGSVGElement>): void => {
    const target = event.target as Element;
    const item = target.closest?.('[data-kind]');
    if (!item || !event.currentTarget.contains(item)) return;
    const id = item.getAttribute('data-id');
    if (id === null) return;
    const kind = item.getAttribute('data-kind');
    if (kind === 'node') {
      const node = elements.nodes.get(id);
      if (node) onNodeClick?.(id, node, event);
    } else if (kind === 'edge') {
      const edge = elements.edges.get(id);
      if (edge) onEdgeClick?.(id, edge, event);
    }
  };

  const clickable = [
    ...(onNodeClick ? (['node'] as const) : []),
    ...(onEdgeClick ? (['edge'] as const) : []),
  ];

  const rootStyle: CSSProperties = {
    position: 'relative',
    overflow: 'hidden',
    background: 'var(--ds-bg)',
    color: 'var(--ds-ink)',
    ...style,
  };

  let body: ReactNode;
  if (ready && scene) {
    const vb = scene.viewBox;
    const label = title ?? scene.title;
    const svgStyle: CSSProperties = live
      ? {
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          outline: 'none',
          ...SCENE_STYLE,
        }
      : {
          // A still picture scales like an image, inside the box and never
          // beyond its natural size, with no script at all.
          position: 'absolute',
          inset: 0,
          margin: 'auto',
          width: `min(100%, ${vb.w}px)`,
          height: `min(100%, ${vb.h}px)`,
          display: 'block',
          ...SCENE_STYLE,
        };
    body = (
      <>
        {/* Gives the root the diagram's height at the width it has, like a
            responsive image, capped at the natural height. A host height
            on the root wins over it. */}
        <div
          aria-hidden='true'
          style={{
            width: '100%',
            aspectRatio: `${vb.w} / ${vb.h}`,
            maxHeight: vb.h,
          }}
        />
        {/* Clicks are delegated from here to the items; reaching nodes by
            keyboard comes with focusable nodes, not with this handler. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
        <svg
          ref={svgRef}
          xmlns='http://www.w3.org/2000/svg'
          className='ds-diagram'
          role='img'
          aria-label={label}
          viewBox={live ? undefined : `${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          style={svgStyle}
          onClick={onClick}
        >
          <desc>{scene.description}</desc>
          <g ref={groupRef}>
            <SceneItems
              scene={scene}
              links={elements.links}
              clickable={clickable}
            />
          </g>
        </svg>
      </>
    );
  } else {
    body = <StateView state={state} props={props} />;
  }

  return (
    <div
      className={className ? `ds-view ${className}` : 'ds-view'}
      style={rootStyle}
      data-theme={themeAttr}
      data-status={state.status}
      aria-busy={state.pending || undefined}
    >
      {body}
    </div>
  );
}
