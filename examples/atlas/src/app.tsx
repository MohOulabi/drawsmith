import type { DiagramDoc, Geometry, Rect } from '@drawsmith/core';
import type { Scene } from '@drawsmith/core/svg';
import {
  createMarks,
  Diagram,
  type DiagramHandle,
  type DiagramSceneState,
  type Viewport,
} from '@drawsmith/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from './data/health';
import { SERVICES, serviceById } from './data/system';
import { renderCard } from './map/card';
import { VIEWS, type ViewId } from './map/document';
import { download, type Mode, mapPng, mapSvg } from './map/export';
import { useSnapshot } from './map/live';
import { marksFor } from './map/marks';
import { DRAWING } from './map/options';
import { viewDocument } from './map/views';
import { Details } from './ui/details';
import { Glyph, Wordmark } from './ui/glyphs';
import { Legend } from './ui/legend';
import { Overview } from './ui/overview';
import { Search } from './ui/search';

/** The marks live outside React: a tick changes the elements whose
 *  words changed and renders nothing else. */
const MARKS = createMarks();

function unwellIn(snapshot: Snapshot): Set<string> {
  const out = new Set<string>();
  for (const [id, r] of snapshot.readings) if (r.status !== 'ok') out.add(id);
  return out;
}

function firstMode(): Mode {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

interface Drawn {
  scene: Scene;
  geometry: Geometry;
  description: string;
}

/** Whether the part on screen holds the whole map, when the overview
 *  would only repeat it. */
function covers(view: Rect, map: Rect): boolean {
  const slack = 2;
  return (
    view.x <= map.x + slack &&
    view.y <= map.y + slack &&
    view.x + view.w >= map.x + map.w - slack &&
    view.y + view.h >= map.y + map.h - slack
  );
}

function clock(date: Date): string {
  return date.toISOString().slice(11, 19);
}

export function App() {
  const snapshot = useSnapshot();
  const [mode, setMode] = useState<Mode>(firstMode);
  const [view, setView] = useState<ViewId>('team');
  const [pending, setPending] = useState<ViewId | null>(null);
  const [doc, setDoc] = useState<DiagramDoc | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [blast, setBlast] = useState(false);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [visible, setVisible] = useState<Rect | null>(null);
  const [zoom, setZoom] = useState(1);
  const [exporting, setExporting] = useState<'svg' | 'png' | null>(null);
  const [said, setSaid] = useState('');
  const map = useRef<DiagramHandle>(null);
  const stage = useRef<HTMLDivElement>(null);
  const after = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = mode;
    root.classList.toggle('dark', mode === 'dark');
  }, [mode]);

  // The first view, laid out before the map shows anything.
  useEffect(() => {
    viewDocument('team').then(setDoc, (e: Error) => setFailed(e.message));
  }, []);

  useEffect(() => {
    if (doc) MARKS.set(marksFor({ doc, snapshot, picked, blast }));
  }, [doc, snapshot, picked, blast]);

  const switchTo = useCallback(
    async (next: ViewId) => {
      setPending(next);
      try {
        const laid = await viewDocument(next, unwellIn(snapshot));
        setView(next);
        setDoc(laid);
        if (picked && !laid.nodes.some(n => n.id === picked)) setPicked(null);
        setSaid(
          `${VIEWS.find(v => v.id === next)?.name}: ${laid.nodes.length} services shown.`
        );
        // Show the whole of the new view while its cards move into place.
        setTimeout(() => map.current?.fit(), 150);
      } catch (e) {
        setFailed((e as Error).message);
      } finally {
        setPending(null);
      }
    },
    [snapshot, picked]
  );

  /** Picks a service, opens its details and brings it into view: on a
   *  view that does not show it, the team view first. */
  const go = useCallback(
    async (id: string) => {
      setPicked(id);
      if (doc && !doc.nodes.some(n => n.id === id)) {
        after.current = id;
        await switchTo('team');
        return;
      }
      const handle = map.current;
      if (!handle) return;
      if ((handle.getViewport()?.zoom ?? 1) < 0.8) {
        handle.zoomTo(1);
        setTimeout(() => handle.focusNode(id), 320);
      } else handle.focusNode(id);
    },
    [doc, switchTo]
  );

  // The overview waits a moment before it shows: while the map fits itself
  // again beside the opening details, a frame or two see part of it only.
  const partial = !!drawn && !(visible && covers(visible, drawn.scene.viewBox));
  const [overview, setOverview] = useState(false);
  useEffect(() => {
    if (!partial) return setOverview(false);
    const timer = setTimeout(() => setOverview(true), 400);
    return () => clearTimeout(timer);
  }, [partial]);

  // A service asked for from another view is shown once its view is in.
  useEffect(() => {
    if (!doc || !after.current) return;
    const id = after.current;
    after.current = null;
    setTimeout(() => go(id), 760);
  }, [doc, go]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !picked) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input')) return;
      setPicked(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picked]);

  const onStateChange = useCallback((state: DiagramSceneState) => {
    if (state.status === 'ok')
      setDrawn({
        scene: state.scene,
        geometry: state.geometry,
        description: state.description.summary,
      });
  }, []);

  const onViewportChange = useCallback((v: Viewport) => {
    setZoom(v.zoom);
    const el = stage.current;
    if (!el) return;
    setVisible({
      x: -v.x / v.zoom,
      y: -v.y / v.zoom,
      w: el.clientWidth / v.zoom,
      h: el.clientHeight / v.zoom,
    });
  }, []);

  const exportAs = async (kind: 'svg' | 'png') => {
    if (!drawn || !doc) return;
    setExporting(kind);
    try {
      const input = {
        scene: drawn.scene,
        geometry: drawn.geometry,
        snapshot,
        marks: marksFor({ doc, snapshot, picked, blast }),
        mode,
        title: `Atlas, ${VIEWS.find(v => v.id === view)?.name.toLowerCase()}`,
        description: drawn.description,
      };
      const stamp = clock(snapshot.at).replaceAll(':', '');
      if (kind === 'svg') {
        const svg = mapSvg(input);
        download(
          new Blob([svg], { type: 'image/svg+xml' }),
          `atlas-${view}-${stamp}.svg`
        );
      } else {
        download(await mapPng(input), `atlas-${view}-${stamp}.png`);
      }
      setSaid(`Exported the map as ${kind.toUpperCase()}.`);
    } finally {
      setExporting(null);
    }
  };

  const counts = useMemo(() => {
    const c = { ok: 0, degraded: 0, down: 0 };
    for (const r of snapshot.readings.values()) c[r.status]++;
    return c;
  }, [snapshot]);
  const down = SERVICES.filter(
    s => snapshot.readings.get(s.id)?.status === 'down'
  );
  const unwellNow = counts.degraded + counts.down;
  const unwellKey = [...unwellIn(snapshot)].sort().join(' ');
  const stale =
    view === 'unhealthy' &&
    doc !== null &&
    doc.meta?.unwell !== undefined &&
    doc.meta.unwell !== unwellKey;
  const pickedName = picked ? serviceById(picked)?.name : null;

  return (
    <div className='app' data-details={picked ? 'open' : 'closed'}>
      <header className='topbar'>
        <Wordmark />
        <p className='place mono'>
          production <span aria-hidden='true'>/</span> eu-west-1
        </p>
        <p className='tally'>
          <span className='sr-only'>Health now: </span>
          <span className='tally-item'>
            <span className='mono'>{SERVICES.length}</span> services
          </span>
          <span className='tally-item' data-status='ok'>
            <span className='status-dot' data-status='ok' />
            <span className='mono'>{counts.ok}</span> healthy
          </span>
          <span className='tally-item' data-status='degraded'>
            <span className='status-dot' data-status='degraded' />
            <span className='mono'>{counts.degraded}</span> degraded
          </span>
          <span className='tally-item' data-status='down'>
            <span className='status-dot' data-status='down' />
            <span className='mono'>{counts.down}</span> down
          </span>
        </p>
        <p className='clock mono' title='Readings arrive every two seconds'>
          <span className='pulse' aria-hidden='true' />
          <span className='sr-only'>Last reading at </span>
          {clock(snapshot.at)} UTC
        </p>
        <div className='topbar-actions'>
          <fieldset className='export' disabled={!drawn || exporting !== null}>
            <legend className='sr-only'>Export the map</legend>
            <span className='export-label' aria-hidden='true'>
              <Glyph name='download' />
            </span>
            <button
              type='button'
              onClick={() => exportAs('svg')}
              aria-label='Export the map as SVG'
              aria-busy={exporting === 'svg'}
            >
              SVG
            </button>
            <button
              type='button'
              onClick={() => exportAs('png')}
              aria-label='Export the map as PNG'
              aria-busy={exporting === 'png'}
            >
              PNG
            </button>
          </fieldset>
          <button
            type='button'
            className='icon-button'
            onClick={() => setMode(m => (m === 'dark' ? 'light' : 'dark'))}
            aria-label={
              mode === 'dark' ? 'Use light colours' : 'Use dark colours'
            }
            title={mode === 'dark' ? 'Light' : 'Dark'}
          >
            <Glyph name={mode === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>

      <nav className='rail' aria-label='Map controls'>
        <section className='rail-section'>
          <h2 className='rail-title'>
            <span className='rail-no'>01</span> Find
          </h2>
          <Search snapshot={snapshot} onGo={go} />
        </section>

        <section className='rail-section'>
          <h2 className='rail-title' id='views-title'>
            <span className='rail-no'>02</span> View
          </h2>
          <div
            className='views'
            role='radiogroup'
            aria-labelledby='views-title'
          >
            {VIEWS.map(v => (
              // A button keeps its look and its press across browsers; the
              // role says it is one choice of three.
              // biome-ignore lint/a11y/useSemanticElements: see above
              <button
                key={v.id}
                type='button'
                role='radio'
                aria-checked={view === v.id}
                aria-busy={pending === v.id}
                disabled={pending !== null}
                className='view'
                onClick={() => (view !== v.id || stale) && switchTo(v.id)}
              >
                <span className='view-name'>
                  {v.name}
                  {v.id === 'unhealthy' && (
                    <span className='view-count mono'>{unwellNow}</span>
                  )}
                </span>
                <span className='view-hint'>{v.hint}</span>
              </button>
            ))}
          </div>
          {stale && (
            <p className='stale'>
              <span>Health has changed since this view was drawn.</span>
              <button
                type='button'
                className='text-button'
                onClick={() => switchTo('unhealthy')}
                disabled={pending !== null}
              >
                Draw it again
              </button>
            </p>
          )}
        </section>

        <section className='rail-section'>
          <h2 className='rail-title'>
            <span className='rail-no'>03</span> Lens
          </h2>
          <button
            type='button'
            className='toggle'
            aria-pressed={blast}
            onClick={() => setBlast(b => !b)}
          >
            <span className='toggle-track' aria-hidden='true'>
              <span className='toggle-thumb' />
            </span>
            <span className='toggle-text'>
              <span className='toggle-name'>Blast radius</span>
              <span className='toggle-hint'>
                {picked
                  ? `Everything that fails if ${pickedName} fails`
                  : 'Pick a service to see what fails with it'}
              </span>
            </span>
          </button>
        </section>

        <section className='rail-section rail-key'>
          <h2 className='rail-title'>
            <span className='rail-no'>04</span> Key
          </h2>
          <Legend />
        </section>
      </nav>

      <main className='stage' ref={stage}>
        <span className='crop crop-tl' aria-hidden='true' />
        <span className='crop crop-tr' aria-hidden='true' />
        <span className='crop crop-bl' aria-hidden='true' />
        <span className='crop crop-br' aria-hidden='true' />
        {failed ? (
          <p className='stage-note' role='alert'>
            {failed}
          </p>
        ) : doc ? (
          <Diagram
            ref={map}
            className='map'
            doc={doc}
            {...DRAWING}
            marks={MARKS}
            renderNode={renderCard}
            viewportMode='full-page'
            title='System map'
            onNodeClick={id => setPicked(id)}
            onStateChange={onStateChange}
            onViewportChange={onViewportChange}
          />
        ) : (
          <p className='stage-note mono' role='status'>
            Laying out {SERVICES.length} services…
          </p>
        )}

        {/* biome-ignore lint/a11y/useSemanticElements: buttons, not form fields */}
        <div className='zoom' role='group' aria-label='Zoom'>
          <button
            type='button'
            className='icon-button'
            onClick={() => map.current?.zoomIn()}
            aria-label='Zoom in'
          >
            <Glyph name='plus' />
          </button>
          <output className='zoom-level mono' aria-label='Zoom level'>
            {Math.round(zoom * 100)}%
          </output>
          <button
            type='button'
            className='icon-button'
            onClick={() => map.current?.zoomOut()}
            aria-label='Zoom out'
          >
            <Glyph name='minus' />
          </button>
          <button
            type='button'
            className='icon-button'
            onClick={() => map.current?.zoomTo(1)}
            aria-label='Actual size'
          >
            <Glyph name='actual' />
          </button>
          <button
            type='button'
            className='icon-button'
            onClick={() => map.current?.fit()}
            aria-label='Fit the whole map'
          >
            <Glyph name='fit' />
          </button>
        </div>

        {drawn && overview && (
          <Overview
            geometry={drawn.geometry}
            bounds={drawn.scene.viewBox}
            visible={visible}
            snapshot={snapshot}
            onPick={go}
          />
        )}
      </main>

      {picked && (
        <Details
          key={picked}
          id={picked}
          onGo={go}
          onClose={() => setPicked(null)}
        />
      )}

      <p className='sr-only' aria-live='polite'>
        {said}
      </p>
      <p className='sr-only' aria-live='polite'>
        {down.length
          ? `Down now: ${down.map(s => s.name).join(', ')}.`
          : 'Nothing is down.'}
      </p>
    </div>
  );
}
