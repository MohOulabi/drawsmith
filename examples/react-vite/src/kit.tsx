import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '@drawsmith/react/ui.css';
import './styles.css';
import './kit.css';

import { createDiagramStore } from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { pngFormat } from '@drawsmith/export/browser';
import type { CanvasHandle } from '@drawsmith/react/edit';
import {
  type ColourPickerProps,
  Editor,
  ExportButton,
  type ExportFormat,
  Inspector,
} from '@drawsmith/react/ui';
import {
  createContext,
  StrictMode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EDIT_SAMPLES } from './edit-samples';
import { EDITOR_AR, PAGE_AR, PAGE_EN, type PageWords, UI_AR } from './kit-ar';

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

type Language = 'en' | 'ar';

/** The kit's export formats with a PNG added: the selection, or the whole
 *  diagram when nothing is selected, at twice the size, on a transparent
 *  background. */
const PNG_FORMATS: Record<
  Language,
  (defaults: readonly ExportFormat[]) => ExportFormat[]
> = {
  en: d => [...d, pngFormat({ scale: 2, background: 'transparent' })],
  ar: d => [
    ...d,
    pngFormat({ scale: 2, background: 'transparent', label: 'صورة PNG' }),
  ],
};

/** The language from the address, so a link can open the page in
 *  Arabic. */
function firstLanguage(): Language {
  return new URLSearchParams(window.location.search).get('lang') === 'ar'
    ? 'ar'
    : 'en';
}

/** The editor with the kit, as one element: `Editor` lays out the
 *  toolbar, the shapes, the canvas, the inspector and layers, the minimap
 *  and zoom, the menus and import and export. The page adds only its own
 *  bar and its colour picker in the inspector's slot. Switching language
 *  swaps both dictionaries and the page's direction. */
function KitPage() {
  usePageTheme();
  const [store] = useState(() => createDiagramStore());
  const [sample, setSample] = useState('architecture');
  const [language, setLanguage] = useState<Language>(firstLanguage);
  const canvas = useRef<CanvasHandle | null>(null);
  const arabic = language === 'ar';
  const page = arabic ? PAGE_AR : PAGE_EN;

  useEffect(() => {
    let live = true;
    sampleDoc(sample).then(doc => {
      if (live) store.load(doc);
    });
    return () => {
      live = false;
    };
  }, [sample, store]);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = language;
    html.dir = arabic ? 'rtl' : 'ltr';
    document.title = page.title;
  }, [language, arabic, page]);

  // The browser check drives the page through these.
  useEffect(() => {
    Object.assign(window, { kitPage: { store, canvas } });
  }, [store]);

  return (
    <div className='kit-page'>
      <header className='bar'>
        <div className='brand'>
          <span className='mark' aria-hidden='true' />
          <h1>{page.title}</h1>
        </div>
        <label className='kit-sample'>
          <span>{page.sample}</span>
          <select value={sample} onChange={e => setSample(e.target.value)}>
            {EDIT_SAMPLES.map(s => (
              <option key={s.id} value={s.id}>
                {page.samples[s.id] ?? s.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type='button'
          className='kit-language'
          lang={arabic ? 'en' : 'ar'}
          onClick={() => setLanguage(arabic ? 'en' : 'ar')}
        >
          {page.language}
        </button>
        <nav className='kit-links'>
          <a className='jump' href='./'>
            {page.viewer}
          </a>
          <a className='jump' href='edit.html'>
            {page.editor}
          </a>
        </nav>
      </header>
      <PageWordsContext.Provider value={page}>
        <main className='kit-main'>
          <Editor
            store={store}
            ref={canvas}
            {...(arabic ? { labels: EDITOR_AR, uiLabels: UI_AR } : {})}
            inspector={<Inspector colourPicker={BrowserPicker} />}
            export={
              <ExportButton
                buttonClassName='ds-ui-editor-export'
                formats={PNG_FORMATS[language]}
              />
            }
          />
        </main>
      </PageWordsContext.Provider>
    </div>
  );
}

/** The page's words, for the colour picker it puts in the inspector. */
const PageWordsContext = createContext<PageWords>(PAGE_EN);

/** The page's own colour picker in the inspector's slot: the browser's.
 *  It sets the colour once a person has chosen, not at every step of a
 *  drag inside the picker, so a choice is one undo step. */
function BrowserPicker(props: ColourPickerProps) {
  const page = useContext(PageWordsContext);
  const { onChange } = props;
  const input = useRef<HTMLInputElement>(null);
  const hex =
    typeof props.value === 'string' && props.value.startsWith('#')
      ? props.value.slice(0, 7)
      : '#808080';
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const chosen = () => onChange(el.value as `#${string}`);
    el.addEventListener('change', chosen);
    return () => el.removeEventListener('change', chosen);
  }, [onChange]);
  return (
    <input
      ref={input}
      key={hex}
      type='color'
      className='kit-picker'
      aria-label={page.picker(props.label)}
      defaultValue={hex}
    />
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
      <KitPage />
    </StrictMode>
  );
}
