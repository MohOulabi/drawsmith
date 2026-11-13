// Drawing on a server: the whole chain runs here, with layout in-process,
// and the page gets the finished diagram in its HTML.
//
// `Diagram` is imported by the package's own name, not by path: that entry
// is marked 'use client', so a Server Component that renders it hands the
// browser a client component with the drawing as a prop, instead of
// running the client's hooks here. Everything else this file uses is
// bundled into the server entry, which never loads the viewport or any
// other browser code.

import type { FontSet } from '@drawsmith/core/font-set';
import type {
  Colors,
  IconSet,
  SceneTransform,
  Theme,
} from '@drawsmith/core/svg';
import {
  DEFAULT_THEME,
  embeddedCss,
  scopedThemeCss,
} from '@drawsmith/core/svg';
import { Diagram, type DiagramProps } from '@drawsmith/react';
import type { CSSProperties, ReactElement } from 'react';
import {
  type DiagramInput,
  type DrawDiagramOptions,
  drawDiagram,
} from '../diagram/draw';
import {
  inputFingerprint,
  keyedTheme,
  themeScope,
  viewerThemeKey,
} from '../diagram/input-key';
import { SCENE_STYLE, SceneItems } from '../diagram/scene';
import { HIDDEN, StateView } from '../diagram/states';
import type { PreparedDiagram } from '../diagram/use-diagram-scene';

/** Options for drawing on a server. */
export interface PrepareDiagramOptions {
  /** The icons nodes are drawn with, such as a set from `@drawsmith/icons`.
   *  The browser shows the drawing as made here; a later input drawn in the
   *  browser uses the icons given to `Diagram` there. */
  icons?: IconSet;
  /** `system` also prepares the colours of both modes for the diagram, so
   *  its first paint follows the reader's setting; see `colorsCss` on
   *  `PreparedDiagram`. */
  colors?: Colors;
  /** The size of nodes the browser draws with content of the host's own;
   *  see `DrawDiagramOptions.nodeSize`. Give the same function as `Diagram` has,
   *  so the drawing made here has the boxes the content needs. Here the
   *  content itself is not drawn: such nodes show their shape and label. */
  nodeSize?: DrawDiagramOptions['nodeSize'];
  /** Tree layouts only: stack the leaves of a parent with more than this
   *  many; see `DrawDiagramOptions.stackLeaves`. Give `Diagram` the same
   *  number, so it knows the drawing made here as its own. */
  stackLeaves?: number;
  /** The theme to measure and draw with; see `DrawDiagramOptions.theme`.
   *  Give `Diagram` the same theme, so the drawing made here is the one it
   *  would make. Its colours are sent with the drawing as `themeCss`. */
  theme?: Theme;
  /** The host's own fonts; see `DrawDiagramOptions.fontSet`. Give
   *  `Diagram` the same set, so the drawing made here is the one it would
   *  make; its files stay here. */
  fontSet?: FontSet;
  /** The host's own drawing, applied to the scene made here: see
   *  `SceneTransform` in `@drawsmith/core/svg`. The browser shows the
   *  drawing as made here; give `Diagram` the same function for the
   *  drawings it makes later. */
  transformScene?: SceneTransform;
}

let scopes = 0;

/** A page-unique id for a diagram's scoped colours. A counter would repeat
 *  across requests in one process, so a random part is added. */
function scopeId(): string {
  scopes = (scopes + 1) % 1_000_000;
  return `drawsmith-${scopes.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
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
  options: PrepareDiagramOptions = {}
): Promise<PreparedDiagram> {
  const result = (await drawDiagram(input, {
    worker: false,
    ...(options.icons ? { icons: options.icons } : {}),
    ...(options.nodeSize ? { nodeSize: options.nodeSize } : {}),
    ...(options.stackLeaves !== undefined
      ? { stackLeaves: options.stackLeaves }
      : {}),
    ...(options.theme ? { theme: options.theme } : {}),
    ...(options.fontSet ? { fontSet: options.fontSet } : {}),
    ...(options.transformScene
      ? { transformScene: options.transformScene }
      : {}),
  })) ?? {
    status: 'error',
    message: 'The drawing was cancelled.',
    warnings: [],
  };
  const { fontSet } = options;
  const key = inputFingerprint(
    input.source,
    input.doc,
    options.theme,
    options.stackLeaves,
    fontSet
  );
  // the theme drawn with: the host's, with the keys the font set gives
  const theme =
    options.theme || fontSet
      ? keyedTheme(options.theme ?? DEFAULT_THEME, fontSet)
      : undefined;
  const scope = viewerThemeKey(options.theme, fontSet);
  const own =
    theme && scope
      ? { themeCss: { scope, css: scopedThemeCss(theme, themeScope(scope)) } }
      : {};
  if (options.colors !== 'system' || result.status !== 'ok')
    return { ...result, key, ...own };
  const id = scopeId();
  return {
    ...result,
    key,
    ...own,
    colorsCss: { id, css: embeddedCss(theme ?? DEFAULT_THEME, 'system', id) },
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
  | 'colors'
  | 'className'
  | 'style'
  | 'label'
  | 'theme'
  | 'stackLeaves'
  | 'fontSet'
> & {
  /** The icons to draw with here; not sent to the browser. */
  icons?: IconSet;
  /** The size of nodes the browser draws with content of its own; see
   *  `PrepareDiagramOptions.nodeSize`. Not sent to the browser. */
  nodeSize?: PrepareDiagramOptions['nodeSize'];
  /** The host's own drawing, applied here; see
   *  `PrepareDiagramOptions.transformScene`. Not sent to the browser. */
  transformScene?: SceneTransform;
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
  const { icons, nodeSize, transformScene, fontSet, ...rest } = props;
  const input: DiagramInput =
    typeof props.source === 'string'
      ? { source: props.source }
      : { doc: props.doc };
  const prepared = await prepareDiagram(input, {
    ...(icons ? { icons } : {}),
    ...(nodeSize ? { nodeSize } : {}),
    ...(props.stackLeaves !== undefined
      ? { stackLeaves: props.stackLeaves }
      : {}),
    ...(transformScene ? { transformScene } : {}),
    ...(props.colors ? { colors: props.colors } : {}),
    ...(props.theme ? { theme: props.theme } : {}),
    ...(fontSet ? { fontSet } : {}),
  });
  return (
    <Diagram
      {...rest}
      {...(fontSet ? { fontSet: forPage(fontSet) } : {})}
      prepared={prepared}
    />
  );
}

/** A font set without its files, which stay on the server: the page
 *  measures and draws from the tables and URLs. As `fontSetForPage` in
 *  `@drawsmith/core/font-set`, written out so this entry does not load
 *  the measurer. */
function forPage(set: FontSet): FontSet {
  return {
    ...set,
    families: set.families.map(f => ({
      name: f.name,
      faces: f.faces.map(({ files: _files, ...rest }) => rest),
    })),
  };
}

/** Props of `StaticDiagram`. */
export interface StaticDiagramProps {
  source?: string;
  doc?: unknown;
  icons?: IconSet;
  /** The size of nodes drawn elsewhere with content of the host's own;
   *  see `PrepareDiagramOptions.nodeSize`. Here they show their shape and label. */
  nodeSize?: PrepareDiagramOptions['nodeSize'];
  /** Tree layouts only: stack the leaves of a parent with more than this
   *  many; see `PrepareDiagramOptions.stackLeaves`. */
  stackLeaves?: number;
  /** `light` or `dark` fixes the colours; `system` follows the reader's
   *  setting with CSS of its own; `page` takes the page's `theme.css`, so a
   *  class on the page switches it. Absent: `page`. */
  colors?: Colors;
  /** The theme to measure and draw with, whose colours are scoped to this
   *  diagram as `Diagram` scopes them. Absent: the default theme. */
  theme?: Theme;
  /** The host's own fonts; see `PrepareDiagramOptions.fontSet`. The page
   *  needs the set's `@font-face` rules (`fontFaceCss`). */
  fontSet?: FontSet;
  /** The host's own drawing; see `PrepareDiagramOptions.transformScene`. */
  transformScene?: SceneTransform;
  className?: string;
  style?: CSSProperties;
  /** The accessible name. Absent: the kind of diagram. */
  label?: string;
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
    ...(props.stackLeaves !== undefined
      ? { stackLeaves: props.stackLeaves }
      : {}),
    ...(props.colors ? { colors: props.colors } : {}),
    ...(props.theme ? { theme: props.theme } : {}),
    ...(props.fontSet ? { fontSet: props.fontSet } : {}),
    ...(props.transformScene ? { transformScene: props.transformScene } : {}),
  });
  const own = p.themeCss;
  const colorMode =
    props.colors === 'light' || props.colors === 'dark'
      ? props.colors
      : undefined;
  const root: CSSProperties = {
    color: 'var(--drawsmith-ink)',
    ...props.style,
  };
  if (p.status !== 'ok')
    return (
      <div
        className={
          props.className
            ? `drawsmith-static ${props.className}`
            : 'drawsmith-static'
        }
        style={root}
        data-theme={colorMode}
        data-drawsmith-theme={own?.scope}
        data-drawsmith-status={p.status}
      >
        {own ? <style>{own.css}</style> : null}
        <StateView state={p} props={{}} />
      </div>
    );
  const vb = p.scene.viewBox;
  const id = p.colorsCss?.id ?? scopeId();
  const d = p.description;
  return (
    <div
      id={id}
      className={
        props.className
          ? `drawsmith-static ${props.className}`
          : 'drawsmith-static'
      }
      style={root}
      data-theme={colorMode}
      data-drawsmith-theme={own?.scope}
      data-drawsmith-status='ok'
    >
      {own ? <style>{own.css}</style> : null}
      {p.colorsCss ? <style>{p.colorsCss.css}</style> : null}
      <svg
        xmlns='http://www.w3.org/2000/svg'
        className='drawsmith-diagram'
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        role='img'
        aria-label={props.label ?? p.scene.title}
        aria-describedby={`${id}-desc`}
        style={{
          display: 'block',
          width: '100%',
          maxWidth: vb.w,
          height: 'auto',
          margin: '0 auto',
          background: 'var(--drawsmith-bg)',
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
