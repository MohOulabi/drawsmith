// The looks page: one candidate look at a time, in three views, with a thin
// bar of the page's own to switch look, view, mode and language. Everything
// it shows is in the address (`?look=`, `view=`, `mode=`, `lang=`,
// `sample=`, `bare=1`), so a link, a screenshot script and a person flipping
// with the keys 1, 2, 3... all see the same page. Looks are found by
// src/looks/registry.ts; see src/looks/types.ts for what a look is.

import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '@drawsmith/react/ui.css';
import './looks.css';

import { createDiagramStore } from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { pngFormat } from '@drawsmith/export/browser';
import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';
import { type CanvasHandle, useThemeScope } from '@drawsmith/react/edit';
import {
  Editor,
  ExportButton,
  type ExportFormat,
  Inspector,
} from '@drawsmith/react/ui';
import {
  type CSSProperties,
  StrictMode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EDIT_SAMPLES } from './edit-samples';
import { EDITOR_AR, UI_AR } from './kit-ar';
import { LOOKS } from './looks/registry';
import type { Look } from './looks/types';
import {
  ARTICLE_DIAGRAM,
  GALLERY,
  type Language,
  REPLY_DIAGRAM,
  WORDS,
} from './looks-words';

const VIEWS = ['editor', 'types', 'page'] as const;
type View = (typeof VIEWS)[number];
type Mode = 'light' | 'dark';

const VIEW_NAMES: Record<View, string> = {
  editor: 'Editor',
  types: 'Diagram types',
  page: 'In a page',
};

/** The samples the editor view can open. */
const EDITOR_SAMPLES = ['architecture', 'k8s', 'services-200', 'large'];

/** What the page shows; the address holds all of it. */
interface Shown {
  look: string;
  view: View;
  mode: Mode;
  lang: Language;
  sample: string;
  bare: boolean;
}

function fromAddress(): Shown {
  const q = new URLSearchParams(window.location.search);
  const look = q.get('look');
  const view = q.get('view') as View | null;
  const sample = q.get('sample');
  return {
    look: LOOKS.some(l => l.id === look) ? (look as string) : 'today',
    view: view && VIEWS.includes(view) ? view : 'editor',
    mode: q.get('mode') === 'dark' ? 'dark' : 'light',
    lang: q.get('lang') === 'ar' ? 'ar' : 'en',
    sample: sample && EDITOR_SAMPLES.includes(sample) ? sample : 'architecture',
    bare: q.get('bare') === '1',
  };
}

function toAddress(s: Shown): string {
  const q = new URLSearchParams();
  q.set('look', s.look);
  q.set('view', s.view);
  q.set('mode', s.mode);
  q.set('lang', s.lang);
  if (s.view === 'editor') q.set('sample', s.sample);
  if (s.bare) q.set('bare', '1');
  return `${window.location.pathname}?${q}`;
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

/** The kit's export formats with a PNG of the selection, or of the whole
 *  diagram, added. */
const PNG_FORMATS: Record<
  Language,
  (defaults: readonly ExportFormat[]) => ExportFormat[]
> = {
  en: d => [...d, pngFormat({ scale: 2, background: false })],
  ar: d => [
    ...d,
    pngFormat({ scale: 2, background: false, label: 'صورة PNG' }),
  ],
};

/** Whether a key went to something that takes typed text: a field, a
 *  dialog, or the canvas while something is selected, where a typed
 *  character starts its label. */
function typedInto(target: EventTarget | null, selecting: boolean): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
    return true;
  if (target.closest('[role="dialog"], dialog')) return true;
  return selecting && target.closest('.drawsmith-canvas') !== null;
}

/** The look's page values, as the custom properties looks.css reads. */
function pageStyle(look: Look): CSSProperties {
  const p = look.page ?? {};
  const out: Record<string, string> = {};
  const set = (name: string, value: string | undefined) => {
    if (value !== undefined) out[`--looks-page-${name}`] = value;
  };
  set('bg', p.background);
  set('ink', p.ink);
  set('muted', p.muted);
  set('font', p.font);
  set('heading-font', p.headingFont);
  set('size', p.size);
  set('leading', p.leading);
  set('measure', p.measure);
  return out as CSSProperties;
}

function LooksPage() {
  const [shown, setShown] = useState<Shown>(fromAddress);
  const look = LOOKS.find(l => l.id === shown.look) ?? (LOOKS[0] as Look);
  const [store] = useState(() => createDiagramStore());
  const [loaded, setLoaded] = useState<string | null>(null);
  const canvas = useRef<CanvasHandle | null>(null);
  const scope = useThemeScope(look.theme);
  const words = WORDS[shown.lang];
  const update = (change: Partial<Shown>) =>
    setShown(s => ({ ...s, ...change }));

  useEffect(() => {
    window.history.replaceState(null, '', toAddress(shown));
  }, [shown]);

  useEffect(() => {
    let live = true;
    setLoaded(null);
    sampleDoc(shown.sample).then(doc => {
      if (!live) return;
      store.load(doc);
      setLoaded(shown.sample);
    });
    return () => {
      live = false;
    };
  }, [shown.sample, store]);

  // 1, 2, 3... choose a look wherever focus is, but in a field, a dialog
  // or a canvas with a selection, so two looks can be flipped in place.
  // The page listens before the canvas does, so on this page those keys
  // are the page's (the editor's 1 for 100% among them).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      const selecting = store.getState().selection.length > 0;
      if (!/^[1-9]$/.test(e.key) || typedInto(e.target, selecting)) return;
      const chosen = LOOKS[Number(e.key) - 1];
      if (!chosen) return;
      e.preventDefault();
      e.stopPropagation();
      setShown(s => ({ ...s, look: chosen.id }));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [store]);

  useEffect(() => {
    document.title = `${look.name}: ${VIEW_NAMES[shown.view]} (Drawsmith looks)`;
  }, [look, shown.view]);

  // The scripts read the page through these.
  useEffect(() => {
    Object.assign(window, {
      looksPage: {
        store,
        canvas,
        looks: LOOKS.map(l => l.id),
        theme: look.theme,
        ready: () => ready(shown.view, loaded === shown.sample, canvas.current),
      },
    });
  }, [store, look, shown.view, shown.sample, loaded]);

  const kit = look.kit ?? {};
  const arabic = shown.lang === 'ar';

  return (
    <>
      {LOOKS.map(l =>
        l.css ? (
          <style key={l.id} data-look-css={l.id}>
            {l.css}
          </style>
        ) : null
      )}
      {shown.bare ? null : <Bar shown={shown} look={look} update={update} />}
      <main
        className='looks-stage'
        data-look={look.id}
        data-view={shown.view}
        data-theme={shown.mode}
        data-drawsmith-theme={scope?.key}
        dir={arabic ? 'rtl' : 'ltr'}
        lang={shown.lang}
        style={pageStyle(look)}
      >
        {scope ? <style>{scope.css}</style> : null}
        {shown.view === 'editor' ? (
          <div className='looks-editor'>
            <h1 className='looks-hidden'>{words.editorName}</h1>
            <Editor
              store={store}
              ref={canvas}
              theme={look.theme}
              {...(look.transformScene
                ? { transformScene: look.transformScene }
                : {})}
              {...(arabic ? { labels: EDITOR_AR, uiLabels: UI_AR } : {})}
              {...(kit.className ? { className: kit.className } : {})}
              {...(kit.toolbar ? { toolbar: kit.toolbar } : {})}
              {...(kit.palette ? { palette: kit.palette } : {})}
              inspector={
                kit.inspector ?? (
                  <Inspector
                    {...(kit.colorPicker
                      ? { colorPicker: kit.colorPicker }
                      : {})}
                  />
                )
              }
              {...(kit.layers ? { layers: kit.layers } : {})}
              {...(kit.minimap ? { minimap: kit.minimap } : {})}
              {...(kit.zoomControls ? { zoomControls: kit.zoomControls } : {})}
              {...(kit.contextMenu ? { contextMenu: kit.contextMenu } : {})}
              {...(kit.commandPalette
                ? { commandPalette: kit.commandPalette }
                : {})}
              {...(kit.importButton ? { importButton: kit.importButton } : {})}
              exportButton={
                kit.exportButton ?? (
                  <ExportButton
                    buttonClassName='drawsmith-ui-editor-export'
                    formats={PNG_FORMATS[shown.lang]}
                  />
                )
              }
            />
          </div>
        ) : shown.view === 'types' ? (
          <Gallery look={look} lang={shown.lang} />
        ) : (
          <Article look={look} lang={shown.lang} />
        )}
      </main>
    </>
  );
}

/** Whether everything in the view is drawn, in its look, with its fonts. */
function ready(
  view: View,
  sampleLoaded: boolean,
  canvas: CanvasHandle | null
): boolean {
  const stage = document.querySelector('.looks-stage');
  if (!stage || document.fonts.status !== 'loaded') return false;
  for (const el of stage.querySelectorAll('.drawsmith-view')) {
    if (el.getAttribute('data-drawsmith-status') === 'loading') return false;
    if (el.getAttribute('aria-busy') === 'true') return false;
    if (
      el.hasAttribute('data-drawsmith-theme') &&
      ![...el.children].some(c => c.tagName === 'STYLE')
    )
      return false;
  }
  if (view !== 'editor') return true;
  const session = canvas?.getSession();
  return (
    sampleLoaded &&
    session?.getStatus() === 'ok' &&
    session.getGeometry() !== null &&
    !session.isBusy()
  );
}

function Gallery(props: { look: Look; lang: Language }) {
  const words = WORDS[props.lang];
  return (
    <div className='looks-gallery'>
      <header className='looks-gallery-head'>
        <h1>{words.galleryTitle}</h1>
        <p>{words.galleryLead}</p>
      </header>
      <div className='looks-cards'>
        {GALLERY.map(item => (
          <section
            key={item.id}
            className='looks-card'
            data-card={item.id}
            aria-labelledby={`card-${item.id}`}
          >
            <h2 className='looks-card-title' id={`card-${item.id}`}>
              {item.title[props.lang]}
            </h2>
            <p className='looks-card-note'>{item.note[props.lang]}</p>
            <Diagram
              source={item.source}
              theme={props.look.theme}
              {...(props.look.transformScene
                ? { transformScene: props.look.transformScene }
                : {})}
              label={item.title[props.lang]}
              className='looks-card-diagram'
              {...(item.icons ? { icons: builtinIconSet } : {})}
            />
          </section>
        ))}
      </div>
    </div>
  );
}

function Article(props: { look: Look; lang: Language }) {
  const w = WORDS[props.lang];
  return (
    <article className='looks-article'>
      <p className='looks-eyebrow'>{w.eyebrow}</p>
      <h1>{w.title}</h1>
      <p className='looks-lead'>{w.lead}</p>
      <p>{w.before}</p>
      <figure className='looks-figure'>
        <Diagram
          source={ARTICLE_DIAGRAM[props.lang]}
          theme={props.look.theme}
          {...(props.look.transformScene
            ? { transformScene: props.look.transformScene }
            : {})}
          className='looks-figure-diagram'
        />
        <figcaption className='looks-caption'>{w.caption}</figcaption>
      </figure>
      <p>{w.after}</p>
      <section className='looks-chat' aria-labelledby='looks-chat-title'>
        <h2 id='looks-chat-title'>{w.chatTitle}</h2>
        <div className='looks-message'>
          <p>{w.question}</p>
        </div>
        <div className='looks-reply'>
          <p>{w.answer}</p>
          <Diagram
            source={REPLY_DIAGRAM[props.lang]}
            theme={props.look.theme}
            {...(props.look.transformScene
              ? { transformScene: props.look.transformScene }
              : {})}
            className='looks-reply-diagram'
          />
          <p>{w.answerAfter}</p>
        </div>
      </section>
    </article>
  );
}

/** The page's own bar: the same in every look, never part of one. */
function Bar(props: {
  shown: Shown;
  look: Look;
  update: (change: Partial<Shown>) => void;
}) {
  const { shown, update } = props;
  return (
    <header className='looks-bar' dir='ltr' lang='en'>
      <label className='looks-bar-field'>
        <span>Look</span>
        <select
          value={shown.look}
          title={props.look.intent}
          onChange={e => update({ look: e.target.value })}
        >
          {LOOKS.map((l, i) => (
            <option key={l.id} value={l.id}>
              {i < 9 ? `${i + 1}  ` : ''}
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <details className='looks-bar-about'>
        <summary>About</summary>
        <p>{props.look.intent}</p>
      </details>
      <Choice
        name='View'
        value={shown.view}
        options={VIEWS.map(v => [v, VIEW_NAMES[v]])}
        onChange={v => update({ view: v as View })}
      />
      <Choice
        name='Mode'
        value={shown.mode}
        options={[
          ['light', 'Light'],
          ['dark', 'Dark'],
        ]}
        onChange={v => update({ mode: v as Mode })}
      />
      <Choice
        name='Language'
        value={shown.lang}
        options={[
          ['en', 'English'],
          ['ar', 'Arabic'],
        ]}
        onChange={v => update({ lang: v as Language })}
      />
      {shown.view === 'editor' ? (
        <label className='looks-bar-field'>
          <span>Sample</span>
          <select
            value={shown.sample}
            onChange={e => update({ sample: e.target.value })}
          >
            {EDITOR_SAMPLES.map(id => (
              <option key={id} value={id}>
                {EDIT_SAMPLES.find(s => s.id === id)?.name ?? id}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <span className='looks-bar-hint'>
        Keys 1 to {Math.min(LOOKS.length, 9)} switch looks
      </span>
    </header>
  );
}

function Choice(props: {
  name: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of toggle buttons, one pressed
    <div className='looks-bar-choice' role='group' aria-label={props.name}>
      {props.options.map(([value, label]) => (
        <button
          key={value}
          type='button'
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// One root for the page's life: a hot reload in the dev server renders
// into the root it made before rather than making a second one.
const container = document.getElementById('root');
if (container) {
  const root: Root =
    (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);
  if (import.meta.hot) import.meta.hot.data.root = root;
  root.render(
    <StrictMode>
      <LooksPage />
    </StrictMode>
  );
}
