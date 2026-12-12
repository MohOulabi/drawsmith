import type { SceneTransform } from '@drawsmith/core/svg';
import { DEFAULT_THEME, shadowLooks } from '@drawsmith/core/theme';
import { builtinIconSet } from '@drawsmith/icons/all';
import {
  createMarks,
  Diagram,
  type DiagramHandle,
  type DiagramSceneState,
} from '@drawsmith/react';
import { useEffect, useRef, useState } from 'react';
import { Article } from './article';
import { SAMPLES } from './samples';

type PageTheme = 'light' | 'dark' | 'auto';

/** Marks on the diagram's elements, which the page's check changes from
 *  outside React (see `Marks`). */
const MARKS = createMarks();

/** `?dim=<id>` draws the element of that id at 40%: a host changing the
 *  scene before it is drawn, through `transformScene`. One function for
 *  the page's life, so the diagram is not drawn again for it. */
const DIM = new URLSearchParams(window.location.search).get('dim');
const dim: SceneTransform | undefined = DIM
  ? scene => ({
      ...scene,
      items: scene.items.map(item =>
        item.id === DIM && item.part !== 'edge-label'
          ? { ...item, opacity: 0.4 }
          : item
      ),
    })
  : undefined;

/** `?cast=<id>` gives the node of that id the theme's `high` shadow, the
 *  same way: a host adds the theme's record to the item, and the drawing
 *  works out the room its filter needs. */
const CAST = new URLSearchParams(window.location.search).get('cast');
const HIGH = shadowLooks(DEFAULT_THEME).find(([name]) => name === 'high')?.[1];
const cast: SceneTransform | undefined =
  CAST && HIGH
    ? scene => ({
        ...scene,
        items: scene.items.map(item =>
          item.id === CAST && item.part === 'node'
            ? {
                ...item,
                shadow: {
                  name: 'high',
                  x: HIGH.x,
                  y: HIGH.y,
                  blur: HIGH.blur,
                  color: `var(--drawsmith-shadow-high,${HIGH.light})`,
                },
              }
            : item
        ),
      })
    : undefined;

/** Both, one after the other, as one function for the page's life. */
const transformScene: SceneTransform | undefined =
  dim && cast
    ? (scene, context) => cast(dim(scene, context), context)
    : (dim ?? cast);

/** Puts the page's theme on <html>, where theme.css looks for it. */
function usePageTheme(theme: PageTheme): void {
  useEffect(() => {
    const html = document.documentElement;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && query.matches);
      html.classList.toggle('dark', dark);
      html.classList.toggle('light', !dark);
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [theme]);
}

interface Line {
  key: string;
  where: string;
  text: string;
}

/** Everything the diagram had to say, one line each. */
function linesOf(state: DiagramSceneState | null): Line[] {
  if (!state) return [];
  return [
    ...state.warnings.map((w, i) => ({
      key: `w${i}`,
      where:
        w.from === 'mermaid'
          ? `${w.line}:${w.column}`
          : w.from === 'document'
            ? w.path || 'doc'
            : 'layout',
      text: w.message,
    })),
  ];
}

/** How long the last drawing took, from the edit to the picture. The first
 *  one also waited for the engine and its font tables to download, so it
 *  says so rather than pass for the time a drawing takes. */
interface Timing {
  ms: number;
  first: boolean;
}

function timingText(t: Timing | null): string {
  if (!t) return '';
  return t.first
    ? `, first drawn in ${t.ms} ms, including loading the engine`
    : `, drawn in ${t.ms} ms`;
}

function statusText(state: DiagramSceneState | null, t: Timing | null): string {
  if (state?.streaming) return 'Arriving…';
  if (!state || state.status === 'loading') return 'Drawing…';
  if (state.pending) return 'Drawing…';
  switch (state.status) {
    case 'ok': {
      const nodes = state.doc.nodes.length;
      return `${nodes} node${nodes === 1 ? '' : 's'}${timingText(t)}`;
    }
    case 'unsupported':
      return `${state.type}: not drawn yet`;
    case 'empty':
      return 'Nothing to draw';
    case 'error':
      return 'Could not draw this';
  }
}

/** Speeds a reply can stream at, in tokens a second. Models write roughly
 *  30 to 80 tokens a second. */
const SPEEDS = [
  { tokens: 30, name: 'Slow' },
  { tokens: 60, name: 'Typical' },
  { tokens: 80, name: 'Fast' },
] as const;

/** Feeds `text` to `onText` a token at a time, three to six characters
 *  each, as a model's reply arrives; calls `onDone` at the end. Returns a
 *  function that stops it. */
function streamText(
  text: string,
  tokensPerSecond: number,
  onText: (sofar: string) => void,
  onDone: () => void
): () => void {
  let at = 0;
  let seed = 7;
  let timer = 0;
  const step = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    at = Math.min(text.length, at + 3 + (seed % 4));
    onText(text.slice(0, at));
    if (at < text.length)
      timer = window.setTimeout(step, 1000 / tokensPerSecond);
    else onDone();
  };
  timer = window.setTimeout(step, 1000 / tokensPerSecond);
  return () => window.clearTimeout(timer);
}

export function App({
  start,
}: {
  /** The sample to open on, with its text; the first one by default. */
  start?: { id: string; text: string };
} = {}) {
  const [theme, setTheme] = useState<PageTheme>('auto');
  const [sample, setSample] = useState(start?.id ?? SAMPLES[0]?.id ?? '');
  const [text, setText] = useState(() => {
    if (start) return start.text;
    const first = SAMPLES[0]?.text;
    return typeof first === 'string' ? first : '';
  });
  const [state, setState] = useState<DiagramSceneState | null>(null);
  const [zoom, setZoom] = useState(1);
  const [timing, setTiming] = useState<Timing | null>(null);
  const drawnOnce = useRef(false);
  const diagram = useRef<DiagramHandle>(null);
  const started = useRef(performance.now());
  // A stream in progress: the text so far is the diagram's source, and the
  // editor shows it growing.
  const [speed, setSpeed] = useState<number>(60);
  const [streaming, setStreaming] = useState(false);
  const stopStream = useRef<(() => void) | null>(null);
  usePageTheme(theme);

  const stream = () => {
    stopStream.current?.();
    const full = text;
    setStreaming(true);
    setText('');
    stopStream.current = streamText(full, speed, setText, () => {
      stopStream.current = null;
      setStreaming(false);
    });
  };

  const stop = () => {
    stopStream.current?.();
    stopStream.current = null;
    setStreaming(false);
  };

  useEffect(() => () => stopStream.current?.(), []);

  const edit = (next: string) => {
    started.current = performance.now();
    setText(next);
  };

  const onStateChange = (next: DiagramSceneState) => {
    setState(next);
    // The check marks the diagram's own nodes, drawn or not.
    if (next.status === 'ok')
      Object.assign(window, { viewPage: { marks: MARKS, doc: next.doc } });
    if (!next.pending && next.status === 'ok') {
      setTiming({
        ms: Math.round(performance.now() - started.current),
        first: !drawnOnce.current,
      });
      drawnOnce.current = true;
    }
  };

  const lines = linesOf(state);

  return (
    <>
      <header className='bar'>
        <div className='brand'>
          <span className='logo' aria-hidden='true' />
          <h1>Drawsmith</h1>
          <span className='tagline'>Mermaid in, a well-drawn diagram out</span>
        </div>
        <a className='jump' href='#in-a-page'>
          See it inside a page
        </a>
        <a className='jump' href='edit.html'>
          Edit a diagram
        </a>
        <a className='jump' href='custom.html'>
          Content of your own
        </a>
        <fieldset className='segmented' aria-label='Theme'>
          {(['light', 'dark', 'auto'] as const).map(t => (
            <label key={t} className={theme === t ? 'on' : undefined}>
              <input
                type='radio'
                name='theme'
                value={t}
                checked={theme === t}
                onChange={() => setTheme(t)}
              />
              {t === 'auto' ? 'System' : t[0]?.toUpperCase() + t.slice(1)}
            </label>
          ))}
        </fieldset>
      </header>

      <main>
        <div className='playground'>
          <section className='editor' aria-label='Mermaid'>
            <div className='samples'>
              {SAMPLES.map(s => (
                <button
                  key={s.id}
                  type='button'
                  className={sample === s.id ? 'chip on' : 'chip'}
                  onClick={() => {
                    stop();
                    setSample(s.id);
                    if (typeof s.text === 'string') edit(s.text);
                    else s.text().then(edit);
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
            <div className='stream'>
              <button
                type='button'
                className='chip'
                data-testid='stream'
                onClick={streaming ? stop : stream}
                disabled={!streaming && text.trim() === ''}
              >
                {streaming ? 'Stop' : 'Stream it'}
              </button>
              <label>
                <span>Speed</span>
                <select
                  value={speed}
                  data-testid='speed'
                  onChange={e => setSpeed(Number(e.target.value))}
                >
                  {SPEEDS.map(s => (
                    <option key={s.tokens} value={s.tokens}>
                      {s.name}, {s.tokens} tokens a second
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <textarea
              value={text}
              readOnly={streaming}
              spellCheck={false}
              aria-label='Mermaid or JSON text'
              onChange={e => {
                setSample('');
                edit(e.target.value);
              }}
            />
            <div className='status' data-testid='status'>
              {statusText(state, timing)}
            </div>
            {lines.length > 0 && (
              <ul className='warnings' data-testid='warnings'>
                {lines.map(l => (
                  <li key={l.key}>
                    <code>{l.where}</code> {l.text}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className='canvas' aria-label='Diagram'>
            <Diagram
              ref={diagram}
              className='canvas-diagram'
              source={text}
              /* Said outright, so typing in the editor is drawn at once
                 and only "Stream it" is treated as a reply arriving. */
              streaming={streaming}
              icons={builtinIconSet}
              /* This panel is a canvas of its own, so a swipe always pans it.
               The diagrams in the article below keep the default, which
               leaves the page's scrolling alone. */
              viewportMode='full-page'
              onStateChange={onStateChange}
              onViewportChange={v => setZoom(v.zoom)}
              marks={MARKS}
              transformScene={transformScene}
            />
            <div
              className='zoom'
              role='toolbar'
              aria-label='Zoom'
              hidden={state?.status !== 'ok'}
            >
              <button
                type='button'
                aria-label='Zoom out'
                onClick={() => diagram.current?.zoomOut()}
              >
                −
              </button>
              <button
                type='button'
                className='percent'
                aria-label={`${Math.round(zoom * 100)}%, show at actual size`}
                onClick={() => diagram.current?.zoomTo(1)}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type='button'
                aria-label='Zoom in'
                onClick={() => diagram.current?.zoomIn()}
              >
                +
              </button>
              <button
                type='button'
                className='fit'
                onClick={() => diagram.current?.fit()}
              >
                Fit
              </button>
            </div>
          </section>
        </div>

        <Article />
      </main>
    </>
  );
}
