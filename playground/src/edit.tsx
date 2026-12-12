import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';
import './edit.css';

import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';
import { fromMermaid } from '@drawsmith/core/mermaid';
import {
  Canvas,
  type CanvasHandle,
  connectedCopy,
  describeSelection,
  type EditorExtension,
  EditorRoot,
  type FeelOptions,
  makeRoom,
  type NodeSpec,
  stepLabel,
  useAnchor,
  useCanvasControls,
  useCommand,
  useContextMenu,
  useDoc,
  useEditorSession,
  useHistory,
  useLabels,
  useNewNodeRequest,
  usePlace,
  useSelection,
  useShapes,
  useTool,
  useViewport,
} from '@drawsmith/react/edit';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot, type Root as ReactRoot } from 'react-dom/client';
import { EDIT_SAMPLES } from './edit-samples';
import { starButton } from './star-button';

/** A click on a node's connection point adds a connected copy of it,
 *  with `?room` the shapes below a node that grows move down, and with
 *  `?star` a star button floats by the node selected. Kept as one array,
 *  so the editor never sees a changed list. */
const SWITCHES = new URLSearchParams(window.location.search);
const EXTENSIONS: readonly EditorExtension[] = [
  connectedCopy,
  ...(SWITCHES.has('room') ? [makeRoom] : []),
  ...(SWITCHES.has('star') ? [starButton] : []),
];

/** The page follows the reader's light or dark setting. */
function usePageTheme(): void {
  useEffect(() => {
    const html = document.documentElement;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      html.classList.toggle('dark', query.matches);
      html.classList.toggle('light', !query.matches);
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);
}

async function sampleDoc(id: string) {
  const sample = EDIT_SAMPLES.find(s => s.id === id) ?? EDIT_SAMPLES[0];
  if (!sample) throw new Error('no samples');
  const text =
    typeof sample.text === 'string' ? sample.text : await sample.text();
  const read = fromMermaid(text);
  if (read.status !== 'ok') throw new Error(`${sample.name} did not import`);
  return read.doc;
}

/** The smallest host: undo and redo, and what is selected. Each control is
 *  a value and a setter from a hook, read from the `EditorRoot` it sits in. */
function Chrome() {
  const { canUndo, canRedo, undo, redo, undoSteps } = useHistory();
  const labels = useLabels();
  const { doc } = useDoc();
  const { ids } = useSelection();
  const last = undoSteps[0];
  return (
    <div className='edit-tools'>
      <button
        type='button'
        onClick={undo}
        disabled={!canUndo}
        title={last ? `Undo ${stepLabel(last.name, labels)}` : undefined}
      >
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <output className='edit-selection'>{describeSelection(doc, ids)}</output>
    </div>
  );
}

/** The select and connect tools, from `useTool`: the pressed one is the
 *  tool in force, and connect gives way to select after one edge. */
function ToolSwitch() {
  const { tool, setTool, tools } = useTool();
  return (
    <div className='edit-tools'>
      {tools
        .filter(t => t.name !== 'connectMany')
        .map(t => (
          <button
            key={t.name}
            type='button'
            aria-pressed={tool === t.name}
            onClick={() =>
              setTool(
                tool === t.name && t.name !== 'select' ? 'select' : t.name
              )
            }
          >
            {t.label}
          </button>
        ))}
    </div>
  );
}

const PALETTE = ['rect', 'diamond', 'ellipse', 'cylinder'];

/** Shapes to add: a click arms the canvas for one click there, a drag
 *  brings one in, and Enter or Space on a button adds one in the middle
 *  of the view. */
function Palette() {
  const shapes = useShapes(PALETTE);
  const { placing, arm, begin, add } = usePlace();
  return (
    <div className='edit-tools edit-palette'>
      {shapes.map(s => {
        const spec: NodeSpec = { shape: s.name };
        return (
          <button
            key={s.name}
            type='button'
            data-shape={s.name}
            aria-pressed={placing?.shape === s.name}
            onPointerDown={e => {
              if (e.button === 0) begin(spec, e);
            }}
            // A click from a key (detail 0) adds at once; one from the
            // pointer arms the canvas.
            onClick={e => (e.detail === 0 ? add(spec) : arm(spec))}
          >
            <svg
              viewBox={s.preview.viewBox}
              width='26'
              height='18'
              overflow='visible'
              aria-hidden='true'
            >
              <path d={s.preview.outline} vectorEffect='non-scaling-stroke' />
            </svg>
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

/** Zoom out, the zoom, zoom in and fit, from `useViewport`. The readout
 *  re-renders when the zoom changes, not while the canvas pans. */
function ZoomControls() {
  const { zoom, canZoomIn, canZoomOut, zoomIn, zoomOut, fit } = useViewport();
  return (
    <div className='edit-tools'>
      <button
        type='button'
        aria-label='Zoom out'
        disabled={!canZoomOut}
        onClick={zoomOut}
      >
        −
      </button>
      <output className='edit-zoom'>{Math.round(zoom * 100)}%</output>
      <button
        type='button'
        aria-label='Zoom in'
        disabled={!canZoomIn}
        onClick={zoomIn}
      >
        +
      </button>
      <button type='button' onClick={fit}>
        Fit
      </button>
    </div>
  );
}

function MenuItem(props: { name: string; done: () => void }) {
  const { label, enabled, run } = useCommand(props.name);
  return (
    <li>
      <button
        type='button'
        disabled={!enabled}
        onClick={() => {
          run();
          props.done();
        }}
      >
        {label}
      </button>
    </li>
  );
}

/** A plain list for a context menu, at the place the canvas asked for.
 *  It takes focus when it opens and gives it back when it closes. */
function ContextMenu() {
  const { request, close } = useContextMenu();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!request) return;
    const back = document.activeElement as HTMLElement | null;
    list.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    const away = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
      if (list.current?.contains(document.activeElement)) back?.focus();
    };
  }, [request, close]);
  if (!request) return null;
  return (
    <ul
      ref={list}
      className='edit-menu'
      aria-label='Selection'
      style={{ left: request.client.x, top: request.client.y }}
    >
      <MenuItem name='duplicate' done={close} />
      <MenuItem name='group' done={close} />
      <MenuItem name='deleteElements' done={close} />
      <MenuItem name='sendToBack' done={close} />
      <MenuItem name='bringForward' done={close} />
    </ul>
  );
}

/** What to make where a new line was dropped on empty canvas: four
 *  shapes in a row at the drop point, the first focused; the arrows move,
 *  Enter or a click makes one, Escape or a press elsewhere makes none. */
function NodeChoices() {
  const { request, complete, cancel } = useNewNodeRequest();
  const editor = useEditorSession();
  const shapes = useShapes().filter(s =>
    ['rect', 'round', 'diamond', 'ellipse'].includes(s.name)
  );
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!request) return;
    list.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const away = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) cancel();
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [request, cancel]);
  if (!request) return null;
  const buttons = () => [
    ...(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? []),
  ];
  return (
    <div
      ref={list}
      role='listbox'
      aria-label='Add a node here'
      aria-orientation='horizontal'
      className='edit-menu edit-choices'
      style={{ left: request.client.x, top: request.client.y }}
      onKeyDown={e => {
        const all = buttons();
        const at = all.indexOf(document.activeElement as HTMLButtonElement);
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
          e.key
        ];
        if (by) {
          e.preventDefault();
          all[(at + by + all.length) % all.length]?.focus();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
          editor?.focus();
        }
      }}
    >
      {shapes.map(s => (
        <button
          key={s.name}
          type='button'
          role='option'
          aria-selected={false}
          data-shape={s.name}
          onClick={() => {
            complete({ shape: s.name });
            editor?.focus();
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** The controls a host builds beside the canvas, from the public hooks
 *  alone; the design system's editor is the designed form of them. */
function Strip() {
  return (
    <div className='edit-strip'>
      <ToolSwitch />
      <Palette />
      <ZoomControls />
      <ContextMenu />
      <NodeChoices />
    </div>
  );
}

const TWO = new URLSearchParams(window.location.search).has('two');
/** `?feel=lucid`: the host's own feel, with connection points shown under
 *  the pointer only, 14 px out of a node and found within a larger
 *  area. Kept as one object, though one written in place would do too. */
const FEEL: FeelOptions | undefined =
  new URLSearchParams(window.location.search).get('feel') === 'lucid'
    ? { connect: { show: 'hover', offset: 14, hit: 40 } }
    : undefined;
/** `?points=arrow`: the host draws each connection point itself, as an
 *  arrow pointing out of its side. The canvas puts it at the point and
 *  still finds the press there; edit.css grows it under the pointer. */
const ARROW_POINTS =
  new URLSearchParams(window.location.search).get('points') === 'arrow';
const OUT = { top: 0, right: 90, bottom: 180, left: 270 } as const;
/** `?knob`: a resize knob of the page's own, an HTML button floating by
 *  the selected node. Its press starts the canvas's own resize from the
 *  bottom right corner, so the drag snaps, keeps its proportions with
 *  Shift and lets go with Escape as the handle there does. */
const KNOB = new URLSearchParams(window.location.search).has('knob');

/** The page's resize knob, beside the one selected node. The canvas's
 *  own keys still resize it, so the button takes no focus. */
function ResizeKnob() {
  const { ids } = useSelection();
  const editor = useCanvasControls();
  const one = ids.length === 1 ? (ids[0] as string) : null;
  // Past the node's own connection points, which stand just outside it.
  const anchor = useAnchor({
    by: one ? { id: one } : null,
    side: 'end',
    gap: 32,
  });
  return (
    <button
      ref={anchor.ref}
      type='button'
      className='resize-knob'
      tabIndex={-1}
      aria-hidden='true'
      title='Drag to resize'
      onPointerDown={e => editor.begin('resize', { handle: 'se' }, e)}
    />
  );
}
/** `?nosnapping`: the host turns snapping off. */
const NO_SNAPPING = new URLSearchParams(window.location.search).has(
  'nosnapping'
);

function EditPage() {
  usePageTheme();
  const [stores] = useState(() =>
    (TWO ? [0, 1] : [0]).map(() => createDiagramStore())
  );
  const [sample, setSample] = useState('architecture');
  const canvases = useRef<(CanvasHandle | null)[]>([]);

  useEffect(() => {
    let live = true;
    sampleDoc(sample).then(doc => {
      if (live) for (const s of stores) s.load(doc);
    });
    return () => {
      live = false;
    };
  }, [sample, stores]);

  // The browser check drives the page through these.
  useEffect(() => {
    Object.assign(window, {
      editPage: { stores, canvases: canvases.current, kinds: { sequence } },
    });
  }, [stores]);

  const first = stores[0] as DiagramStore;
  const canvas = (i: number) => (
    <div className='edit-canvas-wrap'>
      <Canvas
        className='edit-canvas'
        title={TWO ? `Diagram editor ${i + 1}` : 'Diagram editor'}
        ref={handle => {
          canvases.current[i] = handle;
        }}
      >
        {ARROW_POINTS ? (
          <Canvas.ConnectPoints className='arrow-point'>
            {point =>
              point.port in OUT ? (
                <path
                  d='M0 -7L6 5H-6Z'
                  transform={`rotate(${OUT[point.port as keyof typeof OUT]})`}
                />
              ) : (
                point.default
              )
            }
          </Canvas.ConnectPoints>
        ) : null}
      </Canvas>
      {KNOB && i === 0 ? <ResizeKnob /> : null}
    </div>
  );
  // The controls in the bar and the strip sit in the first canvas's
  // `EditorRoot`, so the hooks reach its session; a second canvas has an `EditorRoot`
  // of its own.
  return (
    <EditorRoot
      store={first}
      extensions={EXTENSIONS}
      {...(NO_SNAPPING ? { snapping: false } : {})}
      {...(FEEL ? { feel: FEEL } : {})}
    >
      <div className='edit-page'>
        <header className='bar'>
          <div className='brand'>
            <span className='logo' aria-hidden='true' />
            <h1>Drawsmith editor</h1>
          </div>
          <Chrome />
          <label className='edit-sample'>
            <span>Sample</span>
            <select value={sample} onChange={e => setSample(e.target.value)}>
              {EDIT_SAMPLES.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <a className='jump' href='./'>
            The viewer
          </a>
        </header>
        <Strip />
        <main className={TWO ? 'edit-main two' : 'edit-main'}>
          {canvas(0)}
          {stores[1] ? (
            <EditorRoot store={stores[1]} extensions={EXTENSIONS}>
              {canvas(1)}
            </EditorRoot>
          ) : null}
        </main>
      </div>
    </EditorRoot>
  );
}

// One root for the page's life: a hot reload in the dev server renders
// into the root it made before rather than making a second one.
const container = document.getElementById('root');
if (container) {
  const root: ReactRoot =
    (import.meta.hot?.data.root as ReactRoot | undefined) ??
    createRoot(container);
  if (import.meta.hot) import.meta.hot.data.root = root;
  root.render(
    <StrictMode>
      <EditPage />
    </StrictMode>
  );
}
