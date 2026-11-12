// Drawing on a server: the whole chain runs here, with layout in-process,
// and the page gets the finished diagram in its HTML.
//
// `Diagram` is imported by the package's own name, not by path: that entry
// is marked 'use client', so a Server Component that renders it hands the
// browser a client component with the drawing as a prop, instead of
// running the client's hooks here. Everything else this file uses is
// bundled into the server entry, which never loads the viewport or any
// other browser code.

import type { IconSet } from '@drawsmith/core/svg';
import {
  DEFAULT_THEME,
  type EmbeddedMode,
  embeddedCss,
  renderSvg,
} from '@drawsmith/core/svg';
import { Diagram, type DiagramProps } from '@drawsmith/react';
import type { CSSProperties, ReactElement } from 'react';
import {
  type DiagramInput,
  type DiagramResult,
  type DrawOptions,
  drawDiagram,
} from '../diagram/draw';
import { inputFingerprint } from '../diagram/input-key';
import { SCENE_STYLE, SceneItems } from '../diagram/scene';
import { HIDDEN, StateView } from '../diagram/states';
import type { DiagramTheme } from '../diagram/theme';
import type { PreparedDiagram } from '../diagram/use-diagram-scene';

/** Options for drawing on a server. */
export interface PrepareOptions {
  /** The icons nodes are drawn with, such as a set from `@drawsmith/icons`.
   *  The browser shows the drawing as made here; a later input drawn in the
   *  browser uses the icons given to `Diagram` there. */
  icons?: IconSet;
  /** `auto` also prepares the colours of both modes for the diagram, so
   *  its first paint follows the reader's setting; see `themeCss` on
   *  `PreparedDiagram`. */
  theme?: DiagramTheme;
  /** The size of nodes the browser draws with content of the host's own;
   *  see `DrawOptions.nodeSize`. Give the same function as `Diagram` has,
   *  so the drawing made here has the boxes the content needs. Here the
   *  content itself is not drawn: such nodes show their shape and label. */
  nodeSize?: DrawOptions['nodeSize'];
}

let scopes = 0;

/** A page-unique id for a diagram's scoped colours. A counter would repeat
 *  across requests in one process, so a random part is added. */
function scopeId(): string {
  scopes = (scopes + 1) % 1_000_000;
  return `ds-${scopes.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Draws an input ahead of rendering, for classic server rendering (a
 * loader, `getServerSideProps`) or for a build step. Pass the result to
 * `Diagram` as `prepared`, with the same `source` or `doc`: the component
 * shows it at once and hydrates without drawing again. Plain JSON, so it
 * can be serialised into the page. Never throws.
 *
 *   const prepared = await prepareDiagram({ source });
 *   <Diagram source={source} prepared={prepared} />
 */
export async function prepareDiagram(
  input: DiagramInput,
  options: PrepareOptions = {}
): Promise<PreparedDiagram> {
  const result = (await drawDiagram(input, {
    worker: false,
    ...(options.icons ? { icons: options.icons } : {}),
    ...(options.nodeSize ? { nodeSize: options.nodeSize } : {}),
  })) ?? {
    status: 'error',
    message: 'The drawing was cancelled.',
    warnings: [],
    notes: [],
    layoutNotes: [],
  };
  const key = inputFingerprint(input.source, input.doc);
  if (options.theme !== 'auto' || result.status !== 'ready')
    return { ...result, key };
  const id = scopeId();
  return {
    ...result,
    key,
    themeCss: { id, css: embeddedCss(DEFAULT_THEME, 'auto', id) },
  };
}

/** Props of `ServerDiagram`: those of `Diagram` that a server can send,
 *  which leaves out the callbacks and the ref. */
export type ServerDiagramProps = Pick<
  DiagramProps,
  | 'source'
  | 'doc'
  | 'mode'
  | 'interactive'
  | 'theme'
  | 'className'
  | 'style'
  | 'title'
> & {
  /** The icons to draw with here; not sent to the browser. */
  icons?: IconSet;
  /** The size of nodes the browser draws with content of its own; see
   *  `PrepareOptions.nodeSize`. Not sent to the browser. */
  nodeSize?: PrepareOptions['nodeSize'];
};

/**
 * A React Server Component: draws the diagram on the server and renders
 * `Diagram` with the drawing, so the HTML has the finished picture and the
 * browser adds pan, zoom and the keyboard without drawing again.
 *
 *   export default function Page() {
 *     return <ServerDiagram source={text} />;
 *   }
 *
 * For clicks and other callbacks, render `Diagram` from a client component
 * of your own and give it a `prepared` drawing from `prepareDiagram`.
 */
export async function ServerDiagram(
  props: ServerDiagramProps
): Promise<ReactElement> {
  const { icons, nodeSize, ...rest } = props;
  const input: DiagramInput =
    typeof props.source === 'string'
      ? { source: props.source }
      : { doc: props.doc };
  const prepared = await prepareDiagram(input, {
    ...(icons ? { icons } : {}),
    ...(nodeSize ? { nodeSize } : {}),
    ...(props.theme ? { theme: props.theme } : {}),
  });
  return <Diagram {...rest} prepared={prepared} />;
}

/** Props of `StaticDiagram`. */
export interface StaticDiagramProps {
  source?: string;
  doc?: unknown;
  icons?: IconSet;
  /** The size of nodes drawn elsewhere with content of the host's own;
   *  see `PrepareOptions.nodeSize`. Here they show their shape and label. */
  nodeSize?: PrepareOptions['nodeSize'];
  /** `light` or `dark` fixes the colours; `auto` follows the reader's
   *  setting with CSS of its own. Absent: the page's `theme.css`, so a
   *  class on the page switches it. */
  theme?: DiagramTheme;
  className?: string;
  style?: CSSProperties;
  /** The accessible name. Absent: the kind of diagram. */
  title?: string;
}

/**
 * The diagram as markup and nothing else: no script runs for it, in the
 * page or after. It scales like an image, never beyond its natural size,
 * and carries its description for screen readers. Usable as a Server
 * Component, or rendered to a string at build time.
 */
export async function StaticDiagram(
  props: StaticDiagramProps
): Promise<ReactElement> {
  const input: DiagramInput =
    typeof props.source === 'string'
      ? { source: props.source }
      : { doc: props.doc };
  const p = await prepareDiagram(input, {
    ...(props.icons ? { icons: props.icons } : {}),
    ...(props.nodeSize ? { nodeSize: props.nodeSize } : {}),
    ...(props.theme ? { theme: props.theme } : {}),
  });
  const themeAttr =
    props.theme === 'light' || props.theme === 'dark' ? props.theme : undefined;
  const root: CSSProperties = {
    color: 'var(--ds-ink)',
    ...props.style,
  };
  if (p.status !== 'ready')
    return (
      <div
        className={
          props.className ? `ds-static ${props.className}` : 'ds-static'
        }
        style={root}
        data-theme={themeAttr}
        data-status={p.status}
      >
        <StateView state={p} props={{}} />
      </div>
    );
  const vb = p.scene.viewBox;
  const id = p.themeCss?.id ?? scopeId();
  const d = p.description;
  return (
    <div
      id={id}
      className={props.className ? `ds-static ${props.className}` : 'ds-static'}
      style={root}
      data-theme={themeAttr}
      data-status='ready'
    >
      {p.themeCss ? <style>{p.themeCss.css}</style> : null}
      <svg
        xmlns='http://www.w3.org/2000/svg'
        className='ds-diagram'
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        role='img'
        aria-label={props.title ?? p.scene.title}
        aria-describedby={`${id}-desc`}
        style={{
          display: 'block',
          width: '100%',
          maxWidth: vb.w,
          height: 'auto',
          margin: '0 auto',
          background: 'var(--ds-bg)',
          ...SCENE_STYLE,
        }}
      >
        <SceneItems scene={p.scene} />
      </svg>
      <div id={`${id}-desc`} style={HIDDEN}>
        {d.text}
      </div>
    </div>
  );
}

/** What `renderDiagramSvg` gives. */
export interface RenderedSvg {
  /** The drawing's result: its status, warnings and description. */
  result: DiagramResult;
  /** A standalone `<svg>` string, or null when nothing was drawn. */
  svg: string | null;
}

/**
 * The diagram as a standalone SVG string, for build steps and pipelines
 * that write files or HTML without React. `colors` says which colours the
 * SVG carries: `auto` (default; light, and dark when the reader prefers
 * it), `light`, `dark`, or `none` to take them from the page's
 * `theme.css`.
 */
export async function renderDiagramSvg(
  input: DiagramInput,
  options: {
    icons?: IconSet;
    colors?: EmbeddedMode;
    title?: string;
    /** See `PrepareOptions.nodeSize`: such nodes are drawn with their
     *  shape and label at that size. */
    nodeSize?: PrepareOptions['nodeSize'];
  } = {}
): Promise<RenderedSvg> {
  const p = await prepareDiagram(input, {
    ...(options.icons ? { icons: options.icons } : {}),
    ...(options.nodeSize ? { nodeSize: options.nodeSize } : {}),
  });
  const { key: _, themeCss: __, ...result } = p;
  if (result.status !== 'ready') return { result, svg: null };
  return {
    result,
    svg: renderSvg(result.scene, {
      colors: options.colors ?? 'auto',
      ...(options.title ? { title: options.title } : {}),
      description: result.description.summary,
    }),
  };
}
