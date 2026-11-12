import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '@drawsmith/react/ui.css';
import './styles.css';
import './kit.css';

import { createDiagramStore } from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { Canvas, type CanvasHandle, Root } from '@drawsmith/react/edit';
import {
  type ColourPickerProps,
  ContextMenu,
  Inspector,
  LayersPanel,
  Palette,
  Toolbar,
  UiLabelsProvider,
  ZoomControls,
} from '@drawsmith/react/ui';
import {
  createContext,
  StrictMode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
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

/** The language from the address, so a link can open the page in
 *  Arabic. */
function firstLanguage(): Language {
  return new URLSearchParams(window.location.search).get('lang') === 'ar'
    ? 'ar'
    : 'en';
}

/** The editor with the kit: the toolbar along the top, the shapes down
 *  the side the page starts reading from, zoom controls in a corner and
 *  the context menu, each from @drawsmith/react/ui. Switching language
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
    <Root store={store} {...(arabic ? { labels: EDITOR_AR } : {})}>
      <UiLabelsProvider {...(arabic ? { labels: UI_AR } : {})}>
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
              <div className='kit-toolbar'>
                <Toolbar />
              </div>
              <Palette className='kit-palette' />
              <div className='kit-stage'>
                <Canvas className='kit-canvas' ref={canvas} />
                <ZoomControls className='kit-zoom' />
              </div>
              <ContextMenu />
              <aside className='kit-side'>
                <Inspector
                  className='kit-inspector'
                  colourPicker={BrowserPicker}
                />
                <LayersPanel className='kit-layers' />
              </aside>
            </main>
          </PageWordsContext.Provider>
        </div>
      </UiLabelsProvider>
    </Root>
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

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <KitPage />
    </StrictMode>
  );
