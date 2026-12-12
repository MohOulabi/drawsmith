import type {
  DiagramEdge,
  DiagramNode,
  Id,
  ShowingOptions,
} from '@drawsmith/core';
import {
  createMarks,
  createViewport,
  isMarkStore,
  type MarkOptions,
  type MarkStore,
  readableZoom,
  type Viewport,
  type ViewportController,
  type ViewportMode,
} from '@drawsmith/dom';
import {
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useBackdrops } from './backdrops';
import type {
  RenderEdgeLabel,
  RenderEndLabel,
  RenderFrameTitle,
  RenderNode,
} from './content';
import { CULL_ABOVE, useCulling } from './cull';
import type { DiagramEmpty, DiagramError, DiagramUnsupported } from './draw';
import { FAR_STYLE, type FarLevel, farLevel, farNear, farSizes } from './far';
import { FarItems, type FarWant, useFarDrawing } from './far-layer';
import { MarkContext, MarkedGroup } from './marks-view';
import {
  SCENE_STYLE,
  type SceneFocus,
  SceneItems,
  usePaintScope,
} from './scene';
import { useSlow } from './slow';
import { HIDDEN, progressWords, StateView } from './states';
import { useColorModeAttribute, useViewerTheme } from './theme';
import {
  type Drawing,
  fadeOut,
  type Movements,
  planTransition,
  prefersReducedMotion,
  startTransition,
  type TransitionPlan,
} from './transition';
import {
  type DiagramLoading,
  type DiagramSceneOptions,
  type DiagramSceneState,
  useDiagramScene,
} from './use-diagram-scene';

/** What a host can do to a diagram's view, through `ref`. Every method does
 *  nothing while no diagram is shown, or when `interactive` is false. */
export interface DiagramHandle {
  /** Shows the whole diagram, never larger than its natural size. */
  fit(): void;
  /** Zooms in one step about the centre, as `+` does. */
  zoomIn(): void;
  /** Zooms out one step about the centre, as `-` does. */
  zoomOut(): void;
  /** Zooms about the centre; 1 is the natural size. */
  zoomTo(zoom: number): void;
  /** Back to the view the diagram opened with: the fitted one, or with
   *  `readableFit` the view at that label size from the reading start
   *  where the fitted one would draw labels smaller. */
  reset(): void;
  /** The current view, or null when none is shown. */
  getViewport(): Viewport | null;
  /** Moves keyboard focus to a node, by id; to the first node in reading
   *  order without one. False when there is no such node. */
  focusNode(id?: Id): boolean;
  /** Lays the diagram out afresh and moves everything to its new place;
   *  see `DiagramSceneState.relayout`. Works without `interactive` too. */
  relayout(): void;
}

/** The content module, once loaded: every diagram on the page shares it. */
let contentCode: typeof import('@drawsmith/react/internal/content') | null =
  null;

/** The event that activated a node: a click, or Enter or Space on it. */
export type ActivateEvent = MouseEvent | KeyboardEvent;

/** Props of `Diagram`: what it draws and how (see `DiagramSceneOptions`),
 *  its colours, `page` when absent (see `ShowingOptions`; with `theme`,
 *  the colours are that theme's, in the mode this says, or for `page` in
 *  the mode the page sets with a `dark` class or `data-theme` on an
 *  ancestor), and the host's marks (see `MarkOptions`). */
export interface DiagramProps
  extends DiagramSceneOptions,
    ShowingOptions,
    MarkOptions {
  /** `embedded` (default): the page keeps scrolling over a diagram that has
   *  nowhere to move. `full-page`: the diagram takes every wheel gesture,
   *  for a canvas that fills the window. */
  viewportMode?: ViewportMode;
  /** False for a still picture: no pan, no zoom, no keyboard. Default
   *  true. */
  interactive?: boolean;
  /** The least size, in pixels on screen, of a node's label in the first
   *  view. A diagram that fitted whole would draw its labels smaller, as a
   *  wide flow on a phone does, opens at that size instead, from its top
   *  and its reading start (the left, or the right where the page reads
   *  right to left), and the reader pans to the rest; `fit()` and the 0
   *  key still show the whole diagram. Without a height from the host the
   *  diagram is then as tall as the drawing at that size, never taller
   *  than its natural size. A still picture (`interactive` false) is
   *  always shown whole. Default none: the first view shows the whole
   *  diagram. */
  readableFit?: number;
  /** Classes for the root element. A height given here (or in `style`)
   *  makes the diagram fill that box; without one it takes its own height
   *  at the width it has, never drawn larger than its natural size. */
  className?: string;
  /** Styles for the root element; a height here fills that box, as one
   *  from `className` does. */
  style?: CSSProperties;
  /** The accessible name, as the SVG's `<title>` is in `renderSvg`.
   *  Absent: the kind of diagram (`Flowchart`). */
  title?: string;
  /** A node was clicked (not panned), or Enter or Space was pressed on it,
   *  with the document's node. */
  onNodeClick?: (id: Id, node: DiagramNode, event: ActivateEvent) => void;
  /** An edge or its label was clicked, with the document's edge. */
  onEdgeClick?: (id: Id, edge: DiagramEdge, event: MouseEvent) => void;
  /** Called with every new state: status, warnings, description. */
  onStateChange?: (state: DiagramSceneState) => void;
  /** Called at most once a frame while the view moves. */
  onViewportChange?: (view: Viewport) => void;
  /** Draws nodes with the host's own React content: a node it returns
   *  something for keeps its shape, with the content in place of its label
   *  (see `HostContent` for other choices); undefined leaves it as usual.
   *  Give `nodeSize` for such nodes the document gives no size. The
   *  content is HTML in a layer over the drawing; a press on it is a press
   *  on the node, except on elements marked `data-drawsmith-own-input`, which
   *  take their own pointer and keys. The server's markup, the SVG string
   *  and exports cannot run it, and draw such nodes as if it were not
   *  given. */
  renderNode?: RenderNode;
  /** Draws edges' middle labels with the host's own React content, as
   *  `renderNode` draws nodes. */
  renderEdgeLabel?: RenderEdgeLabel;
  /** Draws edges' end labels with the host's own React content, told
   *  which end, as `renderEdgeLabel` draws middle labels. */
  renderEndLabel?: RenderEndLabel;
  /** Draws frames' titles with the host's own React content, as
   *  `renderNode` draws nodes. */
  renderFrameTitle?: RenderFrameTitle;
  /** Replace what is shown before the first drawing is ready. The state
   *  says which step is running (`progress`); `slow` turns true once the
   *  drawing has taken half a second, when the default view starts saying
   *  so, and never while text is arriving. */
  renderLoading?: (state: DiagramLoading, slow: boolean) => ReactNode;
  /** Replace what is shown for a Mermaid type that cannot be drawn yet;
   *  the state carries the type and the cleaned Mermaid source. */
  renderUnsupported?: (state: DiagramUnsupported) => ReactNode;
  /** Replace what is shown when there is nothing to draw. */
  renderEmpty?: (state: DiagramEmpty) => ReactNode;
  /** Replace what is shown when the input cannot be drawn. */
  renderError?: (state: DiagramError) => ReactNode;
  /** Gives the diagram's handle: fit, zoom, focus a node, lay out afresh
   *  (see `DiagramHandle`). */
  ref?: Ref<DiagramHandle>;
}

const ZOOM_STEP = 1.25;
/** No nodes: what a host's content is drawn for from far away. */
const NO_IDS: ReadonlySet<Id> = new Set();
/** Room kept around a node scrolled into view by keyboard, in pixels. */
const FOCUS_MARGIN = 24;
/** Room between a focused node and its ring, in canvas units. */
const RING_GAP = 4;
/** How near a click must come to a node or an edge that it missed, in
 *  pixels, to count as on it: a thin edge seen from far out is hard to
 *  hit exactly. */
const CLICK_SLACK = 6;

function transformOf(v: Viewport): string {
  return `translate(${v.x} ${v.y}) scale(${v.zoom})`;
}

/** A box in the scene's own units. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Zoom keys handled about a focused node: a factor, or 1 for the
 *  natural size (the `1` key). The viewport's own keys do the same about
 *  the centre when no node has focus; 0 (fit) is left to it. */
const ZOOM_KEYS: Record<string, number> = {
  '+': 1.25,
  '=': 1.25,
  '-': 0.8,
  _: 0.8,
  '1': 1,
};

/** Keys that move the keyboard focus between nodes. Shift with an arrow
 *  is left to the viewport, which pans. */
const MOVES = new Set([
  'ArrowRight',
  'ArrowLeft',
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
]);

/**
 * Draws Mermaid text or a Drawsmith document, with pan, zoom and fit.
 *
 *   <Diagram source={text} />
 *
 * It needs `@drawsmith/core/theme.css` for its colours and
 * `@drawsmith/core/fonts.css` for the fonts its labels are measured with.
 * Bad input never throws: it shows a quiet state, which a host can replace.
 *
 * For people who use a keyboard or a screen reader, the diagram is a figure
 * named by its kind and described in words (`describeDoc`), and its nodes
 * are one tab stop: Tab reaches the current node, Down and Up go through
 * all of them in reading order, Right follows an edge out (again for the
 * next edge), Left goes back the way it came, Home and End jump to the
 * first and last, and Enter or Space activates the node (its link, or
 * `onNodeClick`). Shift with an arrow pans; `+` and `-` zoom, 0 fits, 1 is the
 * natural size.
 *
 * Text that arrives a little at a time, as a model's reply does, grows on
 * screen without jumping: pass `streaming` while it arrives (or nothing,
 * and it is inferred; see `DiagramSceneOptions.streaming`). What is drawn
 * stays where it is, new nodes fade in beside what they connect to, and a
 * view the reader has not moved keeps the whole diagram in sight. When the
 * text is complete the diagram is laid out afresh once and everything moves
 * to its new place in one slow transition. Every movement is skipped for a
 * reader who prefers reduced motion. A screen reader hears the diagram's
 * summary once, when it is complete, not at every line.
 */
export function Diagram(props: DiagramProps): ReactElement {
  const {
    viewportMode = 'embedded',
    interactive = true,
    colors,
    className,
    style,
    title,
    onNodeClick,
    onEdgeClick,
    ref,
  } = props;
  const state = useDiagramScene(props);
  // The least zoom of the first view, from `readableFit` and the theme's
  // label size; 0 when it is not given.
  const least = readableZoom(props.readableFit, props.theme?.node.fontSize);
  const colorMode = useColorModeAttribute(colors);
  const own = useViewerTheme(
    props.theme,
    props.prepared?.themeCss,
    props.fontSet
  );
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const viewport = useRef<ViewportController | null>(null);
  const descriptionId = useId();
  const paintScope = usePaintScope();
  // The first render, on a server and in the browser alike, draws a still
  // picture that needs no script; once mounted, the viewport takes over
  // before the browser paints, with the same picture.
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);

  // Callbacks are read through a ref, so a host passing new functions on
  // every render does not rebuild the viewport.
  const callbacks = useRef(props);
  callbacks.current = props;

  // Plain marks are kept in a store of the view's own, so the items listen
  // the same way whichever the host gives. It starts with them, so a
  // server's markup and the hydrating render draw them too.
  const givenMarks = props.marks;
  const [ownMarks] = useState<MarkStore>(() =>
    createMarks(givenMarks && !isMarkStore(givenMarks) ? givenMarks : undefined)
  );
  const marks = givenMarks
    ? isMarkStore(givenMarks)
      ? givenMarks
      : ownMarks
    : null;
  useLayoutEffect(() => {
    if (givenMarks && !isMarkStore(givenMarks)) ownMarks.set(givenMarks);
  }, [givenMarks, ownMarks]);

  const ready = state.status === 'ok' ? state : null;
  const live = ready !== null && interactive && mounted;

  // From one drawing of the diagram to the next: which items move, which
  // fade in and out. Planned against what is on screen, which the layout
  // effect below records once the plan is in the page.
  const onScreen = useRef<Drawing | null>(null);
  const moving = useRef<Movements>(new WeakMap());
  // biome-ignore lint/correctness/useExhaustiveDependencies: a plan per drawing; motion is read when it is made
  const plan = useMemo<TransitionPlan | null>(() => {
    if (!ready) return null;
    const next = { scene: ready.scene, geometry: ready.geometry };
    const animate = mounted && !prefersReducedMotion();
    return planTransition(animate ? onScreen.current : null, next);
  }, [ready?.scene]);
  const scene = plan?.scene ?? null;
  const [faded, setFaded] = useState<TransitionPlan | null>(null);
  const leaving =
    plan?.before && plan.leaving.size > 0 && faded !== plan ? plan : null;
  const leavingRef = useRef<SVGGElement>(null);

  const elements = useMemo(() => {
    const nodes = new Map<Id, DiagramNode>();
    const edges = new Map<Id, DiagramEdge>();
    for (const n of ready?.doc.nodes ?? []) nodes.set(n.id, n);
    for (const e of ready?.doc.edges ?? []) edges.set(e.id, e);
    return { nodes, edges };
  }, [ready?.doc]);

  // Keyboard reading order, with where each node's edges lead.
  const order = ready?.description.nodes;
  const byId = useMemo(
    () => new Map((order ?? []).map((n, i) => [n.id, { ...n, index: i }])),
    [order]
  );
  const [current, setCurrent] = useState<Id | null>(null);
  const active =
    current !== null && byId.has(current) ? current : order?.[0]?.id;
  const [ring, setRing] = useState<Box | null>(null);
  // How the reader got to each node, so Left goes back, and which edge
  // Right takes next from each node.
  const trail = useRef<Id[]>([]);
  const branch = useRef(new Map<Id, number>());

  const focus = useMemo(() => {
    if (!interactive || !order) return undefined;
    const map = new Map<Id, SceneFocus>();
    const count = order.length;
    order.forEach((n, i) => {
      map.set(n.id, {
        label: `${n.text} ${i + 1} of ${count}.`,
        tabIndex: n.id === active ? 0 : -1,
        role: onNodeClick ? 'button' : 'img',
      });
    });
    return map;
  }, [interactive, order, active, onNodeClick]);

  const cull = useCulling({
    scene,
    doc: ready?.doc,
    geometry: ready?.geometry,
    live,
    wantIndex: onNodeClick !== undefined || onEdgeClick !== undefined,
    pinned: [active, current],
    corners: props.theme?.node.radii,
    shapes: props.shapes,
    kinds: props.kinds,
    defaultLayout: props.defaultLayout,
  });

  // How much is drawn for the zoom (see far.ts): read from the view every
  // frame without React, and set on the svg, whose stylesheet hides text
  // and items; React hears of a change only to keep a merged drawing ready
  // and to hide a host's content.
  const geometry = ready?.geometry;
  const sizes = useMemo(
    () => (scene && geometry ? farSizes(scene, geometry) : null),
    [scene, geometry]
  );
  const level = useRef<FarLevel | null>(null);
  const wanted = useRef<FarWant>('off');
  const [far, setFar] = useState<{ level: FarLevel; want: FarWant }>({
    level: 0,
    want: 'off',
  });
  const backdrops = useBackdrops(ready?.doc);
  const farDrawing = useFarDrawing(live ? scene : null, far.want, backdrops);
  const farOut = live && far.level > 0;

  const { renderNode, renderEdgeLabel, renderEndLabel, renderFrameTitle } =
    props;
  const custom =
    renderNode !== undefined ||
    renderEdgeLabel !== undefined ||
    renderEndLabel !== undefined ||
    renderFrameTitle !== undefined;
  // Content only once the view is live in a browser: the first render, on
  // a server and while hydrating, is the plain picture. Seen from so far
  // that labels are hidden, so is content, and its nodes are drawn plain.
  const culled = useMemo(() => {
    if (!custom || !cull.visible || !scene) return undefined;
    const ids = new Set<Id>();
    for (const i of cull.visible) {
      const id = scene.items[i]?.id;
      if (id !== undefined) ids.add(id);
    }
    return ids;
  }, [custom, cull.visible, scene]);
  // A large scene drawn whole, before culling has planned or because the
  // view takes it all in, still mounts content only for what is near the
  // view: none until the view exists.
  let sight: ReadonlySet<Id> | undefined = farOut ? NO_IDS : culled;
  if (custom && !sight && scene && scene.items.length > CULL_ABOVE) {
    const near = new Set<Id>();
    const r = viewport.current?.visibleRect();
    if (r)
      for (const b of ready?.geometry.nodes ?? [])
        if (
          b.x + b.w >= r.x - r.w / 2 &&
          b.x <= r.x + r.w * 1.5 &&
          b.y + b.h >= r.y - r.h / 2 &&
          b.y <= r.y + r.h * 1.5
        )
          near.add(b.id);
    sight = near;
  }
  const [, seen] = useState(0);
  // The content code is loaded the first time a diagram is given a
  // renderer, so a page that never draws content never loads it.
  const [code, setCode] = useState(contentCode);
  useEffect(() => {
    if (!custom || code) return;
    let on = true;
    import('@drawsmith/react/internal/content').then(
      m => {
        contentCode = m;
        if (on) setCode(m);
      },
      () => {}
    );
    return () => {
      on = false;
    };
  }, [custom, code]);
  const contentMemory = useRef<unknown>(null);
  const content = code?.resolveContent(contentMemory, {
    renderNode,
    renderEdgeLabel,
    renderEndLabel,
    renderFrameTitle,
    doc: mounted ? ready?.doc : undefined,
    geometry: ready?.geometry,
    scene,
    only: sight,
    colorMode: colorMode === 'system' ? undefined : colorMode,
    marks,
    backdrops,
    shapes: props.shapes,
    kinds: props.kinds,
  });

  /** The level for a zoom, set on the svg at once and told to React when
   *  it changes, or when the merged drawing is first wanted or let go. */
  const sizesNow = useRef(sizes);
  sizesNow.current = sizes;
  const leveled = (zoom: number): void => {
    const s = sizesNow.current;
    if (!s) return;
    const next = farLevel(s, zoom, level.current);
    const want: FarWant =
      next === 2 ? 'now' : farNear(s, zoom) ? 'ahead' : 'off';
    if (next === level.current && want === wanted.current) return;
    if (next !== level.current) {
      level.current = next;
      const svg = svgRef.current;
      if (next === 0) svg?.removeAttribute('data-drawsmith-far');
      else svg?.setAttribute('data-drawsmith-far', String(next));
      cull.hold(next === 2);
    }
    wanted.current = want;
    setFar({ level: next, want });
  };

  const apply = (v: Viewport): void => {
    groupRef.current?.setAttribute('transform', transformOf(v));
    leveled(v.zoom);
    contentCode?.placeContent(contentRef.current, v);
    const seen = viewport.current?.visibleRect();
    if (seen) cull.view({ x: seen.x, y: seen.y, w: seen.w, h: seen.h });
    callbacks.current.onViewportChange?.(v);
  };

  // The viewport lives as long as the live drawing. Layout effects, so the
  // first frame the reader sees is already fitted.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scene is read once, at creation; later scenes go through setBounds below
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!live || !svg || !scene) return;
    // The scene's viewBox already has the canvas padding around the drawing.
    const vp = createViewport(svg, {
      mode: viewportMode,
      padding: 0,
      bounds: scene.viewBox,
      readableZoom: least,
    });
    viewport.current = vp;
    apply(vp.get());
    const off = vp.subscribe(apply);
    return () => {
      off();
      vp.destroy();
      viewport.current = null;
      // A still picture draws everything.
      level.current = null;
      wanted.current = 'off';
      svg.removeAttribute('data-drawsmith-far');
      cull.hold(false);
      setFar({ level: 0, want: 'off' });
    };
  }, [live, viewportMode]);

  // A new `readableFit` or label size reaches the live view in place.
  useLayoutEffect(() => {
    viewport.current?.setOptions({ readableZoom: least });
  }, [least]);

  // A large scene's content waits for the view; ask for it once it exists.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per live view
  useLayoutEffect(() => {
    if (custom && live && (scene?.items.length ?? 0) > CULL_ABOVE)
      seen(n => n + 1);
  }, [custom, live]);

  // A new drawing of the same diagram: a fitted view follows it, gliding
  // along with the items, and a view the reader moved stays where it is.
  // The items set off from where they were before the first paint.
  // biome-ignore lint/correctness/useExhaustiveDependencies: apply only touches refs
  useLayoutEffect(() => {
    if (!plan || !ready) return;
    // The same picture again (text that added nothing drawable yet): the
    // view keeps whatever movement it is making.
    if (onScreen.current?.scene === plan.scene) return;
    const group = groupRef.current;
    if (group && plan.before)
      startTransition(
        group,
        plan,
        moving.current,
        viewport.current?.get().zoom ?? 1
      );
    if (contentRef.current && plan.before)
      startTransition(
        contentRef.current,
        plan,
        moving.current,
        viewport.current?.get().zoom ?? 1
      );
    const fading = leavingRef.current;
    if (fading && leaving) fadeOut(fading, () => setFaded(plan));
    onScreen.current = { scene: plan.scene, geometry: ready.geometry };
    const vp = viewport.current;
    if (!vp) return;
    vp.setBounds(plan.scene.viewBox, {
      animate: plan.before !== null,
    });
    apply(vp.get());
  }, [plan]);

  // The content layer goes where the view shows the drawing: moved with
  // the view when it is live, else fitted where the still picture's
  // viewBox puts it, again whenever the picture's box changes size.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the layer exists exactly when custom and mounted
  useLayoutEffect(() => {
    const layer = contentRef.current;
    const svg = svgRef.current;
    if (!layer || !svg || !scene) return;
    const vp = viewport.current;
    if (vp) return code?.placeContent(layer, vp.get());
    const vb = scene.viewBox;
    const settle = (): void => {
      const a = svg.getBoundingClientRect();
      const root = layer.parentElement as HTMLElement;
      const b = root.getBoundingClientRect();
      const k = a.width / vb.w || 1;
      code?.placeContent(layer, {
        x: a.left - b.left - root.clientLeft - vb.x * k,
        y: a.top - b.top - root.clientTop - vb.y * k,
        zoom: k,
      });
    };
    settle();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(settle);
    watch.observe(svg);
    return () => watch.disconnect();
  }, [code, custom, mounted, live, scene?.viewBox]);

  // A new diagram has new nodes: forget the way back and the ring. The
  // same diagram grown or rearranged keeps them, with the ring drawn
  // round the focused node where it now is.
  useEffect(() => {
    if (plan?.before) {
      setRing(r => (r ? ringOf(svgRef.current) : r));
      return;
    }
    trail.current = [];
    branch.current.clear();
    setRing(null);
  }, [plan]);

  // What a screen reader is told: the description of the diagram as it
  // was when its text was last complete, so it is not rebuilt at every
  // line while text arrives, and the summary said once when it settles.
  const told = useRef(ready?.description ?? null);
  if (ready && !state.streaming) told.current = ready.description;
  const [news, setNews] = useState('');
  // Owed from the moment text stops arriving until its last drawing is
  // on screen.
  const owed = useRef(false);
  const wasStreaming = useRef(state.streaming);
  useEffect(() => {
    if (wasStreaming.current && !state.streaming) owed.current = true;
    wasStreaming.current = state.streaming;
    if (state.streaming) owed.current = false;
    if (owed.current && !state.pending) {
      owed.current = false;
      if (ready) setNews(`Diagram complete. ${ready.description.summary}`);
    }
  }, [state.streaming, state.pending, ready]);

  // A first drawing that takes a while says what it is doing, once, in the
  // same region; text that is arriving never does, since the growing
  // diagram is its own progress.
  const slow = useSlow(state.status === 'loading' && !state.streaming);
  const loadingSaid = useRef<string | null>(null);
  useEffect(() => {
    if (slow && state.status === 'loading' && loadingSaid.current === null) {
      const words = progressWords(state.progress);
      loadingSaid.current = words;
      setNews(words);
    } else if (!slow && loadingSaid.current !== null) {
      // Taken back once the wait is over, unless something else has been
      // said since.
      const words = loadingSaid.current;
      loadingSaid.current = null;
      setNews(now => (now === words ? '' : now));
    }
  }, [slow, state]);

  useEffect(() => {
    callbacks.current.onStateChange?.(state);
  }, [state]);

  /** The element that takes focus for a node: its link, or its group. */
  const targetOf = (id: Id): SVGElement | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    for (const el of svg.querySelectorAll<SVGElement>('[data-drawsmith-focus]'))
      if (el.getAttribute('data-drawsmith-focus') === id) return el;
    return null;
  };

  /** Brings a node into view when the reader has zoomed in past it. */
  const reveal = (el: Element): void => {
    const svg = svgRef.current;
    const vp = viewport.current;
    if (!svg || !vp) return;
    const box = el.getBoundingClientRect();
    const view = svg.getBoundingClientRect();
    const dx =
      box.left < view.left + FOCUS_MARGIN
        ? view.left + FOCUS_MARGIN - box.left
        : box.right > view.right - FOCUS_MARGIN
          ? view.right - FOCUS_MARGIN - box.right
          : 0;
    const dy =
      box.top < view.top + FOCUS_MARGIN
        ? view.top + FOCUS_MARGIN - box.top
        : box.bottom > view.bottom - FOCUS_MARGIN
          ? view.bottom - FOCUS_MARGIN - box.bottom
          : 0;
    if (dx || dy) vp.panBy(dx, dy);
  };

  const moveTo = (id: Id): boolean => {
    // A node out of view may not be drawn: draw it first, so it can take
    // focus and be scrolled into view.
    if (!targetOf(id) && byId.has(id)) flushSync(() => setCurrent(id));
    const el = targetOf(id);
    if (!el) return false;
    setCurrent(id);
    // Focus by script still counts as keyboard focus, so the ring shows.
    el.focus({ preventScroll: true });
    return true;
  };

  /** Draws the ring around a focused node, in the scene's units. */
  const onFocus = (event: FocusEvent): void => {
    const el = event.target as Element;
    const id = el.getAttribute?.('data-drawsmith-focus');
    if (!id) return;
    setCurrent(id);
    reveal(el);
    const node = el.closest(
      '[data-drawsmith-kind="node"]'
    ) as SVGGraphicsElement | null;
    let keyboard = true;
    try {
      keyboard = el.matches(':focus-visible');
    } catch {
      // A browser without :focus-visible shows the ring on every focus.
    }
    if (!node || !keyboard || typeof node.getBBox !== 'function') {
      setRing(null);
      return;
    }
    setRing(boxRing(node));
  };

  const onBlur = (event: FocusEvent): void => {
    const to = event.relatedTarget as Element | null;
    if (!to?.getAttribute?.('data-drawsmith-focus')) setRing(null);
  };

  /** Arrow keys walk the nodes; Enter and Space activate one. Runs in the
   *  capture phase, before the viewport's own keys, which a handled key
   *  then leaves alone. */
  const onKeyDown = (event: KeyboardEvent): void => {
    const id = (event.target as Element).getAttribute?.('data-drawsmith-focus');
    if (!id || !order) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const here = byId.get(id);
    if (!here) return;
    if ((event.key === 'Enter' || event.key === ' ') && !event.shiftKey) {
      // A link opens itself on Enter, and its click reaches onNodeClick.
      if (event.key === 'Enter' && (event.target as Element).tagName === 'a')
        return;
      const node = elements.nodes.get(id);
      if (!node) return;
      event.preventDefault();
      if (onNodeClick) onNodeClick(id, node, event);
      else if (event.key === ' ' && (event.target as Element).tagName === 'a')
        (event.target as SVGElement).dispatchEvent(
          new window.MouseEvent('click', { bubbles: true, cancelable: true })
        );
      return;
    }
    // Zoom keys on a focused node zoom about that node, so it stays where
    // the reader is looking instead of sliding off the edge.
    const zoom = ZOOM_KEYS[event.key];
    const vp = viewport.current;
    if (zoom !== undefined && vp) {
      const r = (event.target as Element).getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      event.preventDefault();
      if (zoom === 1) vp.zoomTo(1, { at, animate: true });
      else vp.zoomBy(zoom, { at, animate: true });
      return;
    }
    if (!MOVES.has(event.key) || event.shiftKey) return;
    let next: Id | undefined;
    if (event.key === 'ArrowDown') next = order[here.index + 1]?.id;
    else if (event.key === 'ArrowUp') next = order[here.index - 1]?.id;
    else if (event.key === 'Home') next = order[0]?.id;
    else if (event.key === 'End') next = order.at(-1)?.id;
    else if (event.key === 'ArrowRight') {
      const out = here.next.filter(n => byId.has(n));
      if (out.length) {
        const k = branch.current.get(id) ?? 0;
        next = out[k % out.length];
        branch.current.set(id, k + 1);
        trail.current.push(id);
      }
    } else {
      next = trail.current.pop() ?? here.previous.find(n => byId.has(n));
    }
    // Every handled key is the diagram's, even at the end of the walk, so
    // the viewport does not pan instead.
    event.preventDefault();
    if (next !== undefined && next !== id) moveTo(next);
  };

  // moveTo reads refs and state setters only; order changes the target.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useImperativeHandle(
    ref,
    (): DiagramHandle => ({
      fit: () => viewport.current?.fit({ animate: true }),
      zoomIn: () => viewport.current?.zoomBy(ZOOM_STEP, { animate: true }),
      zoomOut: () => viewport.current?.zoomBy(1 / ZOOM_STEP, { animate: true }),
      zoomTo: zoom => viewport.current?.zoomTo(zoom, { animate: true }),
      reset: () => viewport.current?.fit({ animate: true, opening: true }),
      getViewport: () => viewport.current?.get() ?? null,
      focusNode: id => {
        const target = id ?? order?.[0]?.id;
        return target !== undefined && moveTo(target);
      },
      relayout: () => state.relayout(),
    }),
    [order, state.relayout]
  );

  /** One listener for every node and edge: the item's `<g>` says what it
   *  draws. A pan never gets here, because the viewport swallows the click
   *  that ends one. */
  const onClick = (event: MouseEvent<SVGSVGElement>): void => {
    const target = event.target as Element;
    const item = target.closest?.('[data-drawsmith-kind]');
    let kind = item?.getAttribute('data-drawsmith-kind') ?? null;
    let id = item?.getAttribute('data-drawsmith-id') ?? null;
    if (item && !event.currentTarget.contains(item)) return;
    // A click that missed every node and edge (on the background or inside
    // a frame) may still be within a few pixels of one: ask the index.
    const vp = viewport.current;
    if (kind !== 'node' && kind !== 'edge' && cull.index && vp) {
      const hit = cull.index.hitTest(
        vp.toCanvas(event.clientX, event.clientY),
        {
          zoom: vp.get().zoom,
          tolerance: CLICK_SLACK,
        }
      );
      if (hit && hit.kind !== 'group') {
        kind = hit.kind;
        id = hit.id;
      }
    }
    if (id === null) return;
    if (kind === 'node') {
      const node = elements.nodes.get(id);
      if (node) onNodeClick?.(id, node, event);
    } else if (kind === 'edge') {
      const edge = elements.edges.get(id);
      if (edge) onEdgeClick?.(id, edge, event);
    }
  };

  const clickNodes = onNodeClick !== undefined;
  const clickEdges = onEdgeClick !== undefined;
  // Merged from far away, a large scene drawn whole (a new scene before
  // its culling has planned) keeps only the nodes a keyboard reaches.
  const farVisible = useMemo(() => {
    if (cull.visible || !scene || far.level < 2 || !live) return cull.visible;
    if (scene.items.length <= CULL_ABOVE) return undefined;
    const out = new Set<number>();
    scene.items.forEach((item, i) => {
      if (item.kind === 'node' && (item.id === active || item.id === current))
        out.add(i);
    });
    return out;
  }, [cull.visible, scene, far.level, live, active, current]);
  const swap = farOut ? undefined : content?.swap;
  // The items are drawn again only when what they show changes, not on
  // every render of the view (a host re-rendering as the view moves).
  const items = useMemo(
    () =>
      scene ? (
        <SceneItems
          scene={scene}
          clickable={[
            ...(clickNodes ? (['node'] as const) : []),
            ...(clickEdges ? (['edge'] as const) : []),
          ]}
          {...(focus ? { focus } : {})}
          {...(farVisible ? { visible: farVisible } : {})}
          {...(cull.cut ? { cut: cull.cut } : {})}
          swap={swap}
          group={MarkedGroup}
          paintScope={paintScope}
        />
      ) : null,
    [
      swap,
      scene,
      clickNodes,
      clickEdges,
      focus,
      farVisible,
      cull.cut,
      paintScope,
    ]
  );

  const prepared = props.prepared;
  // A server that drew this diagram for `colors="system"` sent the colours
  // of both modes, scoped to this diagram, so the first paint already
  // follows the reader's setting.
  const systemCss =
    colors === 'system' && ready && prepared?.colorsCss
      ? prepared.colorsCss
      : undefined;

  const rootStyle: CSSProperties = {
    position: 'relative',
    overflow: 'hidden',
    background: 'var(--drawsmith-background)',
    color: 'var(--drawsmith-ink)',
    ...style,
  };

  let body: ReactNode;
  if (ready && scene) {
    const vb = scene.viewBox;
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
          // beyond its natural size, with no script at all. The viewport's
          // fitted view draws exactly this.
          position: 'absolute',
          inset: 0,
          margin: 'auto',
          width: `min(100%, ${vb.w}px)`,
          height: `min(100%, ${vb.h}px)`,
          display: 'block',
          ...SCENE_STYLE,
        };
    const d = told.current ?? {
      summary: 'The diagram is still being drawn.',
      lines: [],
      more: 0,
    };
    body = (
      <>
        {systemCss ? <style>{systemCss.css}</style> : null}
        {/* The diagram in words, for screen readers; a host shows it with
            the state's `description`. */}
        <div id={descriptionId} style={HIDDEN}>
          <p>{d.summary}</p>
          {d.lines.length > 0 ? (
            <ul>
              {d.lines.map((line, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: lines never reorder
                <li key={i}>{line}</li>
              ))}
            </ul>
          ) : null}
          {d.more > 0 ? <p>{`And ${d.more} more.`}</p> : null}
        </div>
        {/* Clicks are delegated from here to the items; the keyboard
            reaches nodes through their own focus targets. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
        {/* biome-ignore lint/a11y/useSemanticElements: an <svg> cannot be a fieldset; group is its role here */}
        <svg
          ref={svgRef}
          xmlns='http://www.w3.org/2000/svg'
          className='drawsmith-diagram'
          role='group'
          aria-roledescription='diagram'
          // The nodes are the tab stop; the viewport must not add another.
          tabIndex={focus ? -1 : undefined}
          viewBox={live ? undefined : `${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          style={svgStyle}
          onClick={onClick}
          onKeyDownCapture={onKeyDown}
          onFocus={onFocus}
          onBlur={onBlur}
        >
          {live ? <style>{FAR_STYLE}</style> : null}
          <g ref={groupRef}>
            {farDrawing ? (
              <FarItems drawing={farDrawing} paintScope={paintScope} />
            ) : null}
            {leaving?.before ? (
              // What the last drawing had and this one does not, fading
              // out beneath it. Drawn without links or focus targets, so
              // nothing in it can take focus.
              // biome-ignore lint/a11y/noAriaHiddenOnFocusable: see above
              <g ref={leavingRef} aria-hidden='true' pointerEvents='none'>
                <SceneItems
                  scene={leaving.before}
                  visible={leaving.leaving}
                  background={false}
                  withLinks={false}
                  paintScope={paintScope}
                />
              </g>
            ) : null}
            <MarkContext.Provider value={marks}>{items}</MarkContext.Provider>
            {ring ? (
              <rect
                className='drawsmith-focus-ring'
                x={ring.x}
                y={ring.y}
                width={ring.w}
                height={ring.h}
                rx={6}
                fill='none'
                stroke='var(--drawsmith-ink)'
                strokeWidth={2.5}
                vectorEffect='non-scaling-stroke'
                pointerEvents='none'
              />
            ) : null}
          </g>
        </svg>
        {/* Gives the root the diagram's height at the width it has, like a
            responsive image, never beyond its natural size. A host height
            on the root wins over it. It is an empty svg, not a div, because
            only an image keeps its natural width in a box that shrinks to
            its content (inline-flex, fit-content, a flex item with no
            basis) and yet gives way to a narrower one. */}
        <svg
          aria-hidden='true'
          focusable='false'
          className='drawsmith-sizer'
          width={vb.w}
          height={vb.h}
          viewBox={`0 0 ${vb.w} ${vb.h}`}
          style={{
            display: 'block',
            width: vb.w,
            maxWidth: '100%',
            height: 'auto',
            aspectRatio: `${vb.w} / ${vb.h}`,
            // With `readableFit` on a diagram that moves, tall enough to
            // show the drawing's height at that size, never beyond its
            // natural size.
            ...(least > 0 && interactive
              ? { minHeight: `${Math.min(vb.h, vb.h * least)}px` }
              : {}),
          }}
        />
        {code && content && custom && mounted ? (
          <code.ContentLayer
            ref={contentRef}
            placed={content.placed}
            marks={marks}
          />
        ) : null}
      </>
    );
  } else {
    body = (
      <StateView state={state} props={props} slow={slow} started={mounted} />
    );
  }

  return (
    <div
      id={systemCss?.id}
      className={className ? `drawsmith-view ${className}` : 'drawsmith-view'}
      style={rootStyle}
      data-drawsmith-mode={colorMode}
      data-drawsmith-theme={own?.key}
      data-drawsmith-status={state.status}
      aria-busy={state.pending || state.streaming || undefined}
      {...(ready
        ? {
            role: 'figure',
            'aria-label': title ?? ready.scene.title,
            'aria-describedby': descriptionId,
          }
        : {})}
    >
      {own?.css ? <style>{own.css}</style> : null}
      {body}
      <div role='status' style={HIDDEN}>
        {news}
      </div>
    </div>
  );
}

/** The ring round a node's drawing, in the scene's units: its box as
 *  drawn, before any movement. */
function boxRing(node: SVGGraphicsElement): Box {
  const b = node.getBBox();
  return {
    x: b.x - RING_GAP,
    y: b.y - RING_GAP,
    w: b.width + 2 * RING_GAP,
    h: b.height + 2 * RING_GAP,
  };
}

/** The ring round the node that has keyboard focus, if one does. */
function ringOf(svg: SVGSVGElement | null): Box | null {
  const el = svg?.ownerDocument.activeElement;
  if (!svg || !el || !svg.contains(el)) return null;
  const node = el.closest(
    '[data-drawsmith-kind="node"]'
  ) as SVGGraphicsElement | null;
  return node && typeof node.getBBox === 'function' ? boxRing(node) : null;
}
