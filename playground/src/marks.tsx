// Live state on a viewer: a small data pipeline whose lines are marked as
// flowing in turn by a timer, with one step marked as failing. How each
// mark looks is the theme's (`marks`), so "Export as seen" draws the same
// state into a PNG as a still picture; the page's own CSS adds only the
// motion along a flowing line.

import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';
import './marks.css';

import type { DiagramDoc } from '@drawsmith/core';
import { createTheme } from '@drawsmith/core/theme';
import {
  createMarks,
  Diagram,
  type DiagramHandle,
  type MarkStore,
} from '@drawsmith/react';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

const QUERY = new URLSearchParams(location.search);
const DARK = QUERY.get('theme') === 'dark';
document.documentElement.classList.toggle('dark', DARK);
document.documentElement.classList.toggle('light', !DARK);

/** The pipeline, placed by hand so the viewer and an export lay it out
 *  alike without a layout engine. */
const PIPELINE: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  direction: 'LR',
  nodes: [
    { id: 'ingest', label: 'Ingest', x: 0, y: 100, w: 120, h: 56 },
    { id: 'parse', label: 'Parse', x: 200, y: 100, w: 120, h: 56 },
    { id: 'enrich', label: 'Enrich', x: 400, y: 30, w: 120, h: 56 },
    { id: 'validate', label: 'Validate', x: 400, y: 170, w: 120, h: 56 },
    { id: 'store', label: 'Store', x: 600, y: 30, w: 120, h: 56 },
    { id: 'report', label: 'Report', x: 600, y: 170, w: 120, h: 56 },
  ],
  edges: [
    { id: 'ingest-parse', from: 'ingest', to: 'parse' },
    { id: 'parse-enrich', from: 'parse', to: 'enrich' },
    { id: 'parse-validate', from: 'parse', to: 'validate' },
    { id: 'enrich-store', from: 'enrich', to: 'store', label: 'rows' },
    { id: 'validate-report', from: 'validate', to: 'report' },
  ],
};

/** How each mark looks, in the canvas and in every picture made from it. */
const THEME = createTheme({
  marks: {
    flowing: { color: 'teal', strokeWidth: 2, dash: true },
    failing: { color: 'rose', strokeWidth: 2, dash: true },
  },
});

/** The lines that carry data at each beat, two or three at a time; the
 *  failing step never passes anything on. */
const BEATS: readonly (readonly string[])[] = [
  ['ingest-parse', 'parse-enrich'],
  ['parse-enrich', 'enrich-store', 'parse-validate'],
  ['ingest-parse', 'enrich-store'],
];

function marksAt(beat: number): Record<string, string> {
  const out: Record<string, string> = { validate: 'failing' };
  for (const id of BEATS[beat % BEATS.length] ?? []) out[id] = 'flowing';
  return out;
}

/** The state as seen, drawn as a PNG: the same document, theme and marks
 *  through `renderDiagram`, flattened and drawn by the export package. */
async function exportPng(marks: MarkStore, scale = 2): Promise<Blob> {
  const [{ renderDiagram }, { renderPng }] = await Promise.all([
    import('@drawsmith/core/render'),
    import('@drawsmith/export/browser'),
  ]);
  const colorMode = DARK ? 'dark' : 'light';
  const drawn = await renderDiagram(PIPELINE, {
    theme: THEME,
    marks,
    colors: colorMode,
  });
  if (drawn.status !== 'ok') throw new Error('The pipeline was not drawn.');
  return renderPng(drawn.svg, { scale, colors: colorMode, theme: THEME });
}

/** What the page's check reads. */
declare global {
  interface Window {
    marksPage?: {
      marks: MarkStore;
      exportPng: (scale?: number) => Promise<Blob>;
      setPaused: (paused: boolean) => void;
      view: () => DiagramHandle | null;
    };
  }
}

function Pipeline(): React.JSX.Element {
  const [marks] = useState(() => createMarks(marksAt(0)));
  const [paused, setPaused] = useState(false);
  const [said, say] = useState('');
  const view = useRef<DiagramHandle>(null);
  useEffect(() => {
    if (paused) return;
    let beat = 0;
    const timer = setInterval(() => marks.set(marksAt(++beat)), 1200);
    return () => clearInterval(timer);
  }, [paused, marks]);
  useEffect(() => {
    window.marksPage = {
      marks,
      exportPng: scale => exportPng(marks, scale),
      setPaused,
      view: () => view.current,
    };
  }, [marks]);
  const save = async () => {
    say('Drawing the picture…');
    try {
      const png = await exportPng(marks);
      const url = URL.createObjectURL(png);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'pipeline.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say('Saved pipeline.png, as the pipeline stands now.');
    } catch (error) {
      say(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <main className='pipeline'>
      <h1>A pipeline, live</h1>
      <p>
        Lines carrying data move along; the step that fails is drawn dashed. How
        each state looks is part of the theme, so a picture saved now shows the
        same state, held still.
      </p>
      <div className='pipeline-controls'>
        <button
          type='button'
          aria-pressed={paused}
          data-action='pause'
          onClick={() => setPaused(p => !p)}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button type='button' data-action='export' onClick={save}>
          Export as seen
        </button>
      </div>
      <Diagram
        ref={view}
        className='pipeline-diagram'
        doc={PIPELINE}
        theme={THEME}
        marks={marks}
        title='A data pipeline'
      />
      <p role='status' data-said>
        {said}
      </p>
    </main>
  );
}

const element = document.getElementById('root');
if (!element) throw new Error('no #root element');
const root = import.meta.hot?.data.root ?? createRoot(element);
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(
  <StrictMode>
    <Pipeline />
  </StrictMode>
);
