'use client';

// The first screen's stage: a model's reply arrives a few characters at a
// time and the real `<Diagram streaming>` draws it as it grows; when the
// text ends, the drawing becomes the real editor, a correction is made in
// it by hand, and the reader may carry on. Until the viewer's code has
// loaded, the stage is the reply whole and its picture drawn when the site
// was built, which is also all of it with scripts off. The editor's code
// is fetched only once the reply has arrived, or as soon as the reader
// reaches for the drawing.

import type { DiagramDoc, PaletteKey } from '@drawsmith/core';
import type { DiagramSceneState } from '@drawsmith/react';
import * as React from 'react';
import { PlayIcon } from '@/components/icons/play';
import { Button } from '@/components/ui/button';
import { Code, type LineMark } from './code';
import { COPY, type Lang } from './copy';
import type { CodeLines } from './highlight';
import type { PaneText } from './live/stage-editor';
import { LiveCode } from './live-code';
import { paint } from './paint';
import { useModule, useReducedMotion } from './shared';
import { REPLY_COLOURS, replyFor, replyText } from './sources';
import { StageFormats } from './stage-formats';

const loadViewer = () => import('./live/viewer');
const loadEditor = () => import('./live/stage-editor');
const StageEditor = React.lazy(loadEditor);

/** How many characters arrive at each tick, in turn: uneven, as a model's
 *  tokens are. */
const CHUNKS = [3, 5, 2, 4, 6, 3, 2, 5, 4, 3] as const;
/** The time between ticks, in milliseconds. */
const TICK_MS = 46;
/** How long the drawing rests on its fresh layout before the editor takes
 *  its place, so the last glide is seen through. */
const REST_MS = 650;

type Phase = 'still' | 'stream' | 'settle' | 'edit';

/** The reply's document with each node's pigment written into its style,
 *  so the editor draws it as the viewer did. */
function coloured(
  doc: DiagramDoc,
  colours: Readonly<Record<string, PaletteKey>>
): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const color = colours[n.id];
      return color && !n.style?.color
        ? { ...n, style: { ...n.style, color } }
        : n;
    }),
  };
}

export function Stage({
  lang,
  known,
  still,
}: {
  lang: Lang;
  /** The whole reply, coloured when the site was built, as a wide page and
   *  a phone get it. */
  known: { wide: CodeLines; narrow: CodeLines };
  /** The reply's picture, drawn when the site was built. */
  still: string;
}): React.JSX.Element {
  const t = COPY[lang];
  // A phone gets the same flow top to bottom (see `replyFor`), decided
  // once the page is in the browser.
  const [narrow, setNarrow] = React.useState(false);
  React.useEffect(() => {
    setNarrow(window.matchMedia('(max-width: 760px)').matches);
  }, []);
  const reply = React.useMemo(() => replyFor(lang, narrow), [lang, narrow]);
  const full = React.useMemo(() => replyText(reply).trimEnd(), [reply]);
  const reduced = useReducedMotion();
  const viewer = useModule(loadViewer, true);
  const [run, setRun] = React.useState(0);
  const [shown, setShown] = React.useState(full.length);
  const [phase, setPhase] = React.useState<Phase>('still');
  const [doc, setDoc] = React.useState<DiagramDoc | null>(null);
  const [ready, setReady] = React.useState(false);
  const [gone, setGone] = React.useState(false);
  const [pane, setPane] = React.useState<PaneText | null>(null);
  const [bar, setBar] = React.useState<HTMLElement | null>(null);
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  // Once the drawing is in the editor, the pane offers its two forms. The
  // reply as written stays chosen: it is the text the visitor watched
  // arrive, and the correction is seen in it; the Drawsmith document sits
  // first, one press away, and follows every edit too.
  const [form, setForm] = React.useState('second');
  const settledAt = React.useRef(0);
  const handed = React.useRef(false);
  const paneRef = React.useRef<HTMLDivElement>(null);
  const done = shown >= full.length;

  // Once the viewer has loaded, the reply starts to arrive; under reduced
  // motion it is there whole from the start.
  React.useEffect(() => {
    if (!viewer || phase !== 'still') return;
    setShown(reduced ? full.length : 0);
    setPhase('stream');
  }, [viewer, phase, reduced, full]);

  const length = reduced ? full.length : shown;
  const text = full.slice(0, length);

  // The reply arrives.
  const streaming = phase === 'stream';
  // biome-ignore lint/correctness/useExhaustiveDependencies: a replay (`run`) starts it again
  React.useEffect(() => {
    if (!streaming || reduced) return;
    let i = 0;
    let at = 0;
    let wait = 0;
    const timer = window.setInterval(() => {
      if (wait > 0) {
        wait--;
        return;
      }
      at = Math.min(full.length, at + (CHUNKS[i++ % CHUNKS.length] ?? 3));
      if (full[at - 1] === '\n') wait = 2;
      setShown(at);
      if (at >= full.length) window.clearInterval(timer);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [full, reduced, streaming, run]);

  // Once it has all arrived, the drawing is laid out afresh.
  React.useEffect(() => {
    if (phase === 'stream' && (done || reduced)) {
      setPhase('settle');
      settledAt.current = performance.now();
      void loadEditor();
    }
  }, [done, reduced, phase]);

  // The pane follows the text as it arrives.
  React.useEffect(() => {
    if (length < 0) return;
    const el = paneRef.current?.querySelector('pre');
    if (el && phase === 'stream') el.scrollTop = el.scrollHeight;
  }, [length, phase]);

  const onState = React.useCallback(
    (state: DiagramSceneState) => {
      if (phase !== 'settle' || state.status !== 'ok' || state.grown) return;
      if (handed.current) return;
      handed.current = true;
      const rest = Math.max(
        0,
        (reduced ? 0 : REST_MS) - (performance.now() - settledAt.current)
      );
      const fresh = coloured(state.doc, REPLY_COLOURS);
      window.setTimeout(() => {
        setDoc(fresh);
        setPhase('edit');
      }, rest);
    },
    [phase, reduced]
  );

  const onReady = React.useCallback(() => setReady(true), []);

  // Where the viewer has the drawing, as a view the editor takes before
  // it is shown, so the swap moves nothing.
  const viewNow = React.useCallback(() => {
    const ground = host?.querySelector(
      '.stage-view svg.drawsmith-diagram [data-drawsmith-part=background]'
    );
    const m = (ground as SVGGraphicsElement | null)?.getScreenCTM();
    if (!host || !m) return null;
    const box = host.getBoundingClientRect();
    return { x: m.e - box.left, y: m.f - box.top, zoom: m.a };
  }, [host]);

  // The viewer fades out once the editor has drawn beneath it.
  React.useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setGone(true), reduced ? 0 : 320);
    return () => window.clearTimeout(id);
  }, [ready, reduced]);

  const replay = () => {
    handed.current = false;
    setGone(false);
    setReady(false);
    setDoc(null);
    setPane(null);
    setForm('second');
    setShown(reduced ? full.length : 0);
    setPhase('stream');
    setRun(r => r + 1);
  };

  // Reaching for the drawing while the reply arrives finishes it at once.
  const reach = () => {
    if (phase === 'stream' && !done) setShown(full.length);
  };

  const editing = phase === 'edit' && ready;
  const marks: readonly LineMark[] | undefined =
    editing && pane ? pane.marks : undefined;
  const note =
    editing && pane
      ? form === 'drawsmith'
        ? t.formats.docNote
        : pane.rewritten
          ? t.stage.rewritten
          : pane.changedLine
            ? t.stage.corrected(pane.changedLine)
            : ''
      : '';
  const status =
    phase === 'still' || phase === 'stream'
      ? t.stage.drawing
      : editing
        ? t.stage.youNow
        : t.stage.loadingEditor;
  const knownLines = narrow ? known.narrow : known.wide;
  const Diagram = viewer?.Diagram;

  return (
    <section
      className='stage'
      aria-label={t.stage.label}
      data-phase={editing ? 'edit' : phase}
    >
      <div className='stage-grid'>
        <div className='stage-pane' ref={paneRef} data-theme='dark'>
          {editing && pane ? (
            <StageFormats
              lang={lang}
              pane={pane}
              value={form}
              onValueChange={setForm}
            />
          ) : (
            <>
              <p className='pane-head'>{t.stage.reply}</p>
              {phase === 'still' ? (
                <Code
                  lines={knownLines}
                  numbered
                  reply
                  label={t.stage.reply}
                  className='pane-code'
                />
              ) : (
                <LiveCode
                  text={text}
                  lang='reply'
                  known={knownLines}
                  numbered
                  reply
                  caret={phase === 'stream' && !reduced}
                  {...(marks ? { marks } : {})}
                  label={t.stage.reply}
                  className='pane-code'
                />
              )}
            </>
          )}
          <p className='pane-note' aria-live='polite'>
            {note}
          </p>
        </div>
        <div
          className='stage-canvas'
          ref={setHost}
          onPointerDown={reach}
          data-ready={ready ? '' : undefined}
        >
          <span className='canvas-tag' dir='ltr' aria-hidden='true'>
            {editing ? '<Canvas />' : '<Diagram streaming />'}
          </span>
          {phase === 'edit' && doc ? (
            <React.Suspense fallback={null}>
              <StageEditor
                key={run}
                doc={doc}
                reply={reply}
                lang={lang}
                correct
                reduced={reduced}
                bar={bar}
                host={host}
                viewNow={viewNow}
                onReady={onReady}
                onPane={setPane}
              />
            </React.Suspense>
          ) : null}
          {gone ? null : (
            <div className='stage-view' data-leaving={ready ? '' : undefined}>
              {Diagram && phase !== 'still' ? (
                <Diagram
                  key={run}
                  className='stage-diagram'
                  source={text}
                  streaming={phase === 'stream' && !reduced}
                  theme={viewer.LINEWEIGHT_THEME}
                  transformScene={paint(REPLY_COLOURS)}
                  onStateChange={onState}
                  title={t.stage.canvasTitle}
                  interactive={false}
                />
              ) : (
                <div
                  className='still-art'
                  // The reply drawn by renderDiagram when the site was built.
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
                  dangerouslySetInnerHTML={{ __html: still }}
                />
              )}
            </div>
          )}
        </div>
      </div>
      <div className='stage-bar'>
        <p className='stage-status' role='status'>
          {status}
        </p>
        <div className='stage-actions' ref={setBar} />
        <Button
          variant='ghost'
          size='sm'
          onClick={replay}
          disabled={!editing}
          data-stage='replay'
        >
          <PlayIcon />
          {t.stage.replay}
        </Button>
      </div>
    </section>
  );
}
