import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';
import './edit.css';

import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import {
  Canvas,
  type CanvasHandle,
  describeSelection,
  Root,
  useDiagram,
  useHistory,
  useSelection,
} from '@drawsmith/react/edit';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EDIT_SAMPLES } from './edit-samples';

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
 *  a value and a setter from a hook, read from the `Root` it sits in. */
function Chrome() {
  const { canUndo, canRedo, undo, redo } = useHistory();
  const { doc } = useDiagram();
  const { ids } = useSelection();
  return (
    <div className='edit-tools'>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <output className='edit-selection'>{describeSelection(doc, ids)}</output>
    </div>
  );
}

/** A toolbar button for the connect tool, built from the editor's
 *  `getTool` and `setTool`: pressed while the tool is on, which is until
 *  one edge is drawn. */
function ConnectButton(props: {
  canvases: { current: (CanvasHandle | null)[] };
}) {
  const [on, setOn] = useState(false);
  const toggle = () => {
    const editor = props.canvases.current[0]?.getEditor();
    if (!editor) return;
    if (editor.getTool() === 'connect') {
      editor.setTool('select');
      return;
    }
    editor.setTool('connect');
    setOn(true);
    const off = editor.subscribe(() => {
      if (editor.getTool() === 'connect') return;
      setOn(false);
      off();
    });
  };
  return (
    <div className='edit-tools' style={{ marginRight: 0 }}>
      <button type='button' aria-pressed={on} onClick={toggle}>
        Connect
      </button>
    </div>
  );
}

const TWO = new URLSearchParams(window.location.search).has('two');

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
    Object.assign(window, { editPage: { stores, canvases: canvases.current } });
  }, [stores]);

  const first = stores[0] as DiagramStore;
  return (
    <div className='edit-page'>
      <header className='bar'>
        <div className='brand'>
          <span className='mark' aria-hidden='true' />
          <h1>Drawsmith editor</h1>
        </div>
        <Root store={first}>
          <Chrome />
        </Root>
        <ConnectButton canvases={canvases} />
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
      <main className={TWO ? 'edit-main two' : 'edit-main'}>
        {stores.map((store, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the stores never change
          <Root key={i} store={store}>
            <Canvas
              className='edit-canvas'
              title={TWO ? `Diagram editor ${i + 1}` : 'Diagram editor'}
              ref={handle => {
                canvases.current[i] = handle;
              }}
            />
          </Root>
        ))}
      </main>
    </div>
  );
}

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <EditPage />
    </StrictMode>
  );
