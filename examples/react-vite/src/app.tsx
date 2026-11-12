import { builtinIcons } from '@drawsmith/icons/all';
import {
  Diagram,
  type DiagramHandle,
  type DiagramState,
} from '@drawsmith/react';
import { useEffect, useRef, useState } from 'react';
import { Article } from './article';
import { SAMPLES } from './samples';

type PageTheme = 'light' | 'dark' | 'auto';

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
function linesOf(state: DiagramState | null): Line[] {
  if (!state) return [];
  return [
    ...state.warnings.map((w, i) => ({
      key: `w${i}`,
      where: `${w.line}:${w.column}`,
      text: w.message,
    })),
    ...state.notes.map((n, i) => ({
      key: `n${i}`,
      where: n.path || 'doc',
      text: n.message,
    })),
    ...state.layoutNotes.map((n, i) => ({
      key: `l${i}`,
      where: 'layout',
      text: n.message,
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

function statusText(state: DiagramState | null, t: Timing | null): string {
  if (!state || state.status === 'loading') return 'Drawing…';
  if (state.pending) return 'Drawing…';
  switch (state.status) {
    case 'ready': {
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

export function App() {
  const [theme, setTheme] = useState<PageTheme>('auto');
  const [sample, setSample] = useState(SAMPLES[0]?.id ?? '');
  const [text, setText] = useState(SAMPLES[0]?.text ?? '');
  const [state, setState] = useState<DiagramState | null>(null);
  const [zoom, setZoom] = useState(1);
  const [timing, setTiming] = useState<Timing | null>(null);
  const drawnOnce = useRef(false);
  const diagram = useRef<DiagramHandle>(null);
  const started = useRef(performance.now());
  usePageTheme(theme);

  const edit = (next: string) => {
    started.current = performance.now();
    setText(next);
  };

  const onStateChange = (next: DiagramState) => {
    setState(next);
    if (!next.pending && next.status === 'ready') {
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
          <span className='mark' aria-hidden='true' />
          <h1>Drawsmith</h1>
          <span className='tagline'>Mermaid in, a well-drawn diagram out</span>
        </div>
        <a className='jump' href='#in-a-page'>
          See it inside a page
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
                    setSample(s.id);
                    edit(s.text);
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
            <textarea
              value={text}
              spellCheck={false}
              aria-label='Mermaid text'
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
              icons={builtinIcons}
              /* This panel is a canvas of its own, so a swipe always pans it.
               The diagrams in the article below keep the default, which
               leaves the page's scrolling alone. */
              mode='full-page'
              onStateChange={onStateChange}
              onViewportChange={v => setZoom(v.zoom)}
            />
            <div
              className='zoom'
              role='toolbar'
              aria-label='Zoom'
              hidden={state?.status !== 'ready'}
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
