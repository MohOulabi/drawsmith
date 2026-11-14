// The looks page: one look of the drawing at a time, in two views (every
// diagram type, and diagrams inside an article), with a thin bar of the
// page's own to switch look, view, mode and language. Everything it shows
// is in the address (`?look=`, `view=`, `mode=`, `lang=`, `bare=1`), so a
// link, a screenshot script and a person flipping with the keys 1, 2, 3...
// all see the same page. Looks are found by src/looks/registry.ts; see
// src/looks/types.ts for what a look is.

import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './looks.css';

import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';
import { useThemeScope } from '@drawsmith/react/edit';
import { type CSSProperties, StrictMode, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LOOKS } from './looks/registry';
import type { Look } from './looks/types';
import {
  ARTICLE_DIAGRAM,
  GALLERY,
  type Language,
  REPLY_DIAGRAM,
  WORDS,
} from './looks-words';

const VIEWS = ['types', 'page'] as const;
type View = (typeof VIEWS)[number];
type Mode = 'light' | 'dark';

const VIEW_NAMES: Record<View, string> = {
  types: 'Diagram types',
  page: 'In a page',
};

/** What the page shows; the address holds all of it. */
interface Shown {
  look: string;
  view: View;
  mode: Mode;
  lang: Language;
  bare: boolean;
}

function fromAddress(): Shown {
  const q = new URLSearchParams(window.location.search);
  const look = q.get('look');
  const view = q.get('view') as View | null;
  return {
    look: LOOKS.some(l => l.id === look) ? (look as string) : 'today',
    view: view && VIEWS.includes(view) ? view : 'types',
    mode: q.get('mode') === 'dark' ? 'dark' : 'light',
    lang: q.get('lang') === 'ar' ? 'ar' : 'en',
    bare: q.get('bare') === '1',
  };
}

function toAddress(s: Shown): string {
  const q = new URLSearchParams();
  q.set('look', s.look);
  q.set('view', s.view);
  q.set('mode', s.mode);
  q.set('lang', s.lang);
  if (s.bare) q.set('bare', '1');
  return `${window.location.pathname}?${q}`;
}

/** Whether a key went to something that takes typed text. */
function typedInto(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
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
  const scope = useThemeScope(look.theme);
  const update = (change: Partial<Shown>) =>
    setShown(s => ({ ...s, ...change }));

  useEffect(() => {
    window.history.replaceState(null, '', toAddress(shown));
  }, [shown]);

  // 1, 2, 3... choose a look wherever focus is, but in a field, so two
  // looks can be flipped in place.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      if (!/^[1-9]$/.test(e.key) || typedInto(e.target)) return;
      const chosen = LOOKS[Number(e.key) - 1];
      if (!chosen) return;
      e.preventDefault();
      e.stopPropagation();
      setShown(s => ({ ...s, look: chosen.id }));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    document.title = `${look.name}: ${VIEW_NAMES[shown.view]} (Drawsmith looks)`;
  }, [look, shown.view]);

  // The scripts read the page through these.
  useEffect(() => {
    Object.assign(window, {
      looksPage: {
        looks: LOOKS.map(l => l.id),
        theme: look.theme,
        ready,
      },
    });
  }, [look]);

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
        {shown.view === 'types' ? (
          <Gallery look={look} lang={shown.lang} />
        ) : (
          <Article look={look} lang={shown.lang} />
        )}
      </main>
    </>
  );
}

/** Whether everything in the view is drawn, in its look, with its fonts. */
function ready(): boolean {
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
  return true;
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
