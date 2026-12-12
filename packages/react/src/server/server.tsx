// Drawing on a server: the whole chain runs here, with layout in-process,
// and the page gets the finished diagram in its HTML.
//
// `Diagram` is imported by the package's own name, not by path: that entry
// is marked 'use client', so a Server Component that renders it hands the
// browser a client component with the drawing as a prop, instead of
// running the client's hooks here. Everything else this file uses is
// bundled into the server entry, which never loads the viewport or any
// other browser code.

import type { MarkOptions, ShowingOptions } from '@drawsmith/core';
import type { FontSet } from '@drawsmith/core/font-set';
import { markScene, marksOf, shadowNames } from '@drawsmith/core/svg';
import {
  DEFAULT_THEME,
  embeddedCss,
  fontSetTheme,
  scopedThemeCss,
} from '@drawsmith/core/theme';
import { Diagram, type DiagramProps } from '@drawsmith/react';
import type { CSSProperties, ReactElement } from 'react';
import { type DiagramInput, drawDiagram } from '../diagram/draw';
import {
  inputFingerprint,
  themeScope,
  viewerThemeKey,
} from '../diagram/input-key';
import { SCENE_STYLE, SceneItems } from '../diagram/scene';
import { HIDDEN, StateView } from '../diagram/states';
import type { PreparedDiagram } from '../diagram/use-diagram-scene';

/**
 * Options for drawing on a server: the drawing's (see `ShowingOptions`).
 * Give `Diagram` the same theme, font set, `stackLeavesOver` and
 * `defaultLayout`, which the fingerprint holds, so it knows the drawing
 * made here as its own. The host's own definitions and functions (`shapes`, `layouts`, `icons`,
 * `nodeSize`, `transformScene`) are used here and not sent: the browser
 * shows the drawing as made here, and a host gives `Diagram` the same ones
 * for the drawings it makes later. `colors: 'system'` also prepares the
 * colours of both modes, so the first paint follows the reader's setting
 * (see `colorsCss` on `PreparedDiagram`); the theme's colours are sent as
 * `themeCss`, and a font set's files stay here. Nodes with content of the
 * host's own show their shape and label here, in the boxes `nodeSize`
 * gives. Marks are not part of a prepared drawing: `ServerDiagram` sends
 * them to the browser, and `StaticDiagram` draws them into its picture.
 */
export type PrepareDiagramOptions = Omit<ShowingOptions, 'marks'>;

let scopes = 0;

/** A page-unique id for a diagram's scoped colours and description: part
 *  of the input's fingerprint and a count. Nothing random goes in, since a
 *  host that prerenders (Next with `cacheComponents` on) refuses a page
 *  whose render reads `Math.random()`; two diagrams on one page differ by
 *  their input or their count. */
function scopeId(key: string): string {
  scopes = (scopes + 1) % 1_000_000;
  return `drawsmith-${key.replace(/[^0-9a-z]/gi, '').slice(0, 8)}${scopes.toString(36)}`;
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
  const { colors: _colors, ...drawing } = options;
  const result = (await drawDiagram(input, {
    ...drawing,
    worker: false,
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
    options.stackLeavesOver,
    fontSet,
    options.defaultLayout
  );
  // the theme drawn with: the host's, with the keys the font set gives
  const base = options.theme ?? DEFAULT_THEME;
  const theme =
    options.theme || fontSet
      ? fontSet
        ? fontSetTheme(fontSet, base)
        : base
      : undefined;
  const scope = viewerThemeKey(options.theme, fontSet);
  const own =
    theme && scope
      ? {
          themeCss: {
            scope,
            css: scopedThemeCss(theme, themeScope(scope), options.colors),
          },
        }
      : {};
  if (options.colors !== 'system' || result.status !== 'ok')
    return { ...result, key, ...own };
  const id = scopeId(key);
  return {
    ...result,
    key,
    ...own,
    colorsCss: {
      id,
      css: embeddedCss(
        theme ?? DEFAULT_THEME,
        'system',
        id,
        shadowNames(result.scene.items)
      ),
    },
  };
}

/** Props of `ServerDiagram`: those of `Diagram` that a server can send,
 *  which leaves out the callbacks and the ref, every drawing option, and
 *  the host's marks. The host's own definitions and functions are drawn with
 *  here and not sent to the browser; see `PrepareDiagramOptions`. Marks
 *  are sent as they stand (a store is read once), written on the server's
 *  markup as `data-drawsmith-mark` and drawn by the theme's stylesheet, so
 *  the first paint shows them and hydration finds what was drawn. */
export type ServerDiagramProps = Pick<
  DiagramProps,
  | 'source'
  | 'doc'
  | 'viewportMode'
  | 'interactive'
  | 'className'
  | 'style'
  | 'title'
> &
  PrepareDiagramOptions &
  MarkOptions;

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
  const {
    source,
    doc,
    viewportMode,
    interactive,
    className,
    style,
    title,
    marks: givenMarks,
    ...options
  } = props;
  const input: DiagramInput = typeof source === 'string' ? { source } : { doc };
  const prepared = await prepareDiagram(input, options);
  const marks = marksOf(givenMarks);
  // What the fingerprint holds and the page can take goes to the browser;
  // the host's definitions and functions stay here.
  const { colors, theme, stackLeavesOver, fontSet, defaultLayout } = options;
  const sent: DiagramProps = {
    ...(source !== undefined ? { source } : {}),
    ...(doc !== undefined ? { doc } : {}),
    ...(viewportMode !== undefined ? { viewportMode } : {}),
    ...(interactive !== undefined ? { interactive } : {}),
    ...(className !== undefined ? { className } : {}),
    ...(style !== undefined ? { style } : {}),
    ...(title !== undefined ? { title } : {}),
    ...(colors !== undefined ? { colors } : {}),
    ...(theme !== undefined ? { theme } : {}),
    ...(stackLeavesOver !== undefined ? { stackLeavesOver } : {}),
    ...(defaultLayout !== undefined ? { defaultLayout } : {}),
    ...(fontSet ? { fontSet: forPage(fontSet) } : {}),
    ...(marks ? { marks } : {}),
  };
  return <Diagram {...sent} prepared={prepared} />;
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

/** Props of `StaticDiagram`: the input, the drawing's options (see
 *  `PrepareDiagramOptions`; `colors` is `page` when absent, and `system`
 *  follows the reader's setting with CSS of its own), the host's marks,
 *  drawn into the picture as the theme styles them, and the root's. */
export interface StaticDiagramProps extends PrepareDiagramOptions, MarkOptions {
  /** Mermaid text, bare or inside a chat reply, or a document written as
   *  JSON text (text that starts with `{`). Takes precedence over `doc`. */
  source?: string;
  /** A Drawsmith document, or any JSON value (or JSON text) that should be
   *  one; it is repaired by `coerceDoc`. Used when `source` is absent. */
  doc?: unknown;
  /** Classes for the root element. */
  className?: string;
  /** Styles for the root element; the picture scales to its width, never
   *  beyond its natural size. */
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
  const {
    source,
    doc,
    className: _c,
    style: _s,
    title: _t,
    marks,
    ...options
  } = props;
  const input: DiagramInput = typeof source === 'string' ? { source } : { doc };
  const p = await prepareDiagram(input, options);
  const own = p.themeCss;
  const colorMode =
    props.colors === 'light' ||
    props.colors === 'dark' ||
    props.colors === 'system'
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
        data-drawsmith-mode={colorMode}
        data-drawsmith-theme={own?.scope}
        data-drawsmith-status={p.status}
      >
        {own ? <style>{own.css}</style> : null}
        <StateView state={p} props={{}} />
      </div>
    );
  const vb = p.scene.viewBox;
  const id = p.colorsCss?.id ?? scopeId(p.key);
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
      data-drawsmith-mode={colorMode}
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
        aria-label={props.title ?? p.scene.title}
        aria-describedby={`${id}-desc`}
        // Its natural width, given way to a narrower box, as an image: a
        // width of 100% would be 0 in a box that shrinks to its content.
        style={{
          display: 'block',
          width: vb.w,
          maxWidth: '100%',
          height: 'auto',
          margin: '0 auto',
          background: 'var(--drawsmith-background)',
          ...SCENE_STYLE,
        }}
      >
        <SceneItems
          scene={markScene(p.scene, marks, options.theme ?? DEFAULT_THEME)}
          paintScope={`${id}-`}
        />
      </svg>
      <div id={`${id}-desc`} style={HIDDEN}>
        {d.text}
      </div>
    </div>
  );
}
