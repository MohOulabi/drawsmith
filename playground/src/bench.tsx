// A page for timing the viewer, driven by scripts/bench.ts. It draws one
// diagram filling the window and offers two things to a script:
//
//   ?view=<file>   shows a drawing prepared ahead of time (as a server
//                  would send it), then `window.bench.frames(kind, count)`
//                  pans or zooms it with one synthetic wheel event a frame
//                  and gives back the time between frames.
//   ?chain=<file>  draws a document through the whole chain in this
//                  browser and gives back how long each step took, in
//                  `window.bench.chain`.
//
// The files are served by the script next to the page.

import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Diagram,
  type DiagramHandle,
  type PreparedDiagram,
} from '@drawsmith/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/** What a prepared file holds: the input and its drawing. */
interface Prepared {
  doc: unknown;
  prepared: PreparedDiagram;
}

/** How long each step of the chain took, in milliseconds. */
interface ChainTimes {
  import: number;
  sizing: number;
  layout: number;
  scene: number;
  drawing: number;
  nodes: number;
  items: number;
}

interface Bench {
  ready: boolean;
  error?: string;
  handle: DiagramHandle | null;
  frames(kind: 'pan' | 'zoom', count: number): Promise<number[]>;
  chain?: ChainTimes;
}

declare global {
  interface Window {
    bench: Bench;
  }
}

const params = new URLSearchParams(location.search);
const viewFile = params.get('view');
const chainFile = params.get('chain');

/** Two frames: the next paint has happened. */
function painted(): Promise<void> {
  return new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
}

/** Dispatches one wheel event a frame on the diagram and records the time
 *  from each frame to the next. A pan swipes round a circle, so it keeps
 *  reaching new parts of the diagram; a zoom pinches out for half the
 *  frames and back in for the rest, about the middle of the view. */
function frames(kind: 'pan' | 'zoom', count: number): Promise<number[]> {
  const svg = document.querySelector('.drawsmith-view svg');
  if (!svg) return Promise.resolve([]);
  const r = svg.getBoundingClientRect();
  const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  const times: number[] = [];
  let last = 0;
  let i = 0;
  return new Promise(resolve => {
    const tick = (now: number): void => {
      if (last) times.push(now - last);
      last = now;
      if (i >= count) {
        resolve(times);
        return;
      }
      const t = (i / count) * 2 * Math.PI;
      const event =
        kind === 'pan'
          ? new WheelEvent('wheel', {
              deltaX: Math.cos(t) * 30,
              deltaY: Math.sin(t) * 30,
              ...at,
              bubbles: true,
              cancelable: true,
            })
          : new WheelEvent('wheel', {
              deltaY: i < count / 2 ? 6 : -6,
              ctrlKey: true,
              ...at,
              bubbles: true,
              cancelable: true,
            });
      i++;
      svg.dispatchEvent(event);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

window.bench = { ready: false, handle: null, frames };

function View({ data }: { data: Prepared }) {
  const ref = useRef<DiagramHandle>(null);
  useLayoutEffect(() => {
    window.bench.handle = ref.current;
  });
  return (
    <Diagram
      ref={ref}
      doc={data.doc}
      prepared={data.prepared}
      viewportMode='full-page'
      style={{ height: '100vh' }}
      onStateChange={s => {
        if (s.status === 'ok' && !s.pending)
          painted().then(() => {
            window.bench.ready = true;
          });
      }}
    />
  );
}

/** Draws a document step by step, timing each, then shows the result
 *  through `Diagram` and times the drawing until it is painted. */
async function chain(doc: unknown): Promise<{
  times: Omit<ChainTimes, 'drawing'>;
  prepared: PreparedDiagram;
}> {
  const [core, svg, layout, text, faces, input] = await Promise.all([
    import('@drawsmith/core'),
    import('@drawsmith/core/svg'),
    import('@drawsmith/core/layout'),
    import('@drawsmith/core/text'),
    import('@drawsmith/core/text/faces/default'),
    import('../../packages/react/src/diagram/input-key'),
  ]);
  const measurer = text.createTableMeasurer(faces.DEFAULT_FACES);
  const shapes = core.shapeRegistry();
  const raw = JSON.stringify(doc);
  let t = performance.now();
  const coerced = core.coerceDoc(JSON.parse(raw)).doc as DiagramDoc;
  const tImport = performance.now() - t;
  t = performance.now();
  const measured = svg.measure(coerced, { shapes, measurer });
  const tSizing = performance.now() - t;
  t = performance.now();
  const laid = await layout.layoutDoc(coerced, measured.sizes, { shapes });
  const tLayout = performance.now() - t;
  if (!laid.ok) throw new Error(`layout failed: ${laid.reason}`);
  t = performance.now();
  const scene = svg.buildScene(coerced, measured, laid.geometry, { shapes });
  const tScene = performance.now() - t;
  return {
    times: {
      import: tImport,
      sizing: tSizing,
      layout: tLayout,
      scene: tScene,
      nodes: coerced.nodes.length,
      items: scene.items.length,
    },
    prepared: {
      status: 'ok',
      scene,
      doc: coerced,
      geometry: laid.geometry,
      description: core.describeDoc(coerced),
      warnings: laid.notes.map(n => ({ ...n, from: 'layout' as const })),
      key: input.inputFingerprint(undefined, doc),
    } as PreparedDiagram,
  };
}

function Chain({ doc }: { doc: unknown }) {
  const [shown, setShown] = useState<Prepared | null>(null);
  useLayoutEffect(() => {
    chain(doc)
      .then(({ times, prepared }) => {
        const start = performance.now();
        setShown({ doc, prepared });
        painted().then(() => {
          window.bench.chain = {
            ...times,
            drawing: performance.now() - start,
          };
          window.bench.ready = true;
        });
      })
      .catch(e => {
        window.bench.error = String(e);
      });
  }, [doc]);
  return shown ? (
    <Diagram
      doc={shown.doc}
      prepared={shown.prepared}
      viewportMode='full-page'
      style={{ height: '100vh' }}
    />
  ) : null;
}

async function start(): Promise<void> {
  const root = document.getElementById('root');
  if (!root) return;
  const file = viewFile ?? chainFile;
  if (!file) {
    root.textContent = 'Give ?view=<file> or ?chain=<file>.';
    return;
  }
  const data = await (await fetch(`/bench-data/${file}`)).json();
  await document.fonts.ready;
  // One root for the page's life: a hot reload in the dev server renders
  // into the root it made before rather than making a second one.
  const made: Root =
    (import.meta.hot?.data.root as Root | undefined) ?? createRoot(root);
  if (import.meta.hot) import.meta.hot.data.root = made;
  made.render(
    viewFile ? <View data={data as Prepared} /> : <Chain doc={data} />
  );
}

start().catch(e => {
  window.bench.error = String(e);
});
