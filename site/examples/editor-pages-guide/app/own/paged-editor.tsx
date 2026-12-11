'use client';

import type { DiagramStore } from '@drawsmith/core/edit';
import { createDiagramStore } from '@drawsmith/core/edit';
import {
  addPage,
  coerceFile,
  type DiagramFile,
  readPageLink,
  setPageDoc,
} from '@drawsmith/core/file';
import {
  Canvas,
  EditorRoot,
  useDiagramStore,
  useSelection,
} from '@drawsmith/react/edit';
import { useRef, useState } from 'react';
import orderPages from '../../lib/order-pages.json';

export function PagedEditor({
  onSave,
}: {
  onSave?: (file: DiagramFile) => void;
}) {
  const [file, setFile] = useState(() => coerceFile(orderPages).file);
  const [shown, setShown] = useState(file.pages[0]?.id ?? '');
  // The latest file, for a store's listener made with an older one.
  const latest = useRef(file);
  latest.current = file;

  // [!mark stores:20] [!note One store per page, made the first time the page is shown, so each keeps its own undo.]
  const stores = useRef(new Map<string, DiagramStore>());
  function storeOf(id: string): DiagramStore {
    let store = stores.current.get(id);
    if (store) return store;
    const page = latest.current.pages.find(p => p.id === id);
    store = createDiagramStore({ doc: page?.doc });
    let written = store.getState().doc;
    store.subscribe(() => {
      const { doc, gesture } = store.getState();
      // [!note Written once a drag ends, not on every frame of it.]
      if (gesture || doc === written) return;
      written = doc;
      const next = setPageDoc(latest.current, id, doc);
      latest.current = next;
      setFile(next);
      onSave?.(next);
    });
    stores.current.set(id, store);
    return store;
  }

  // [!mark add:6]
  function add() {
    const next = addPage(latest.current, { name: 'New page' });
    latest.current = next;
    setFile(next);
    setShown(next.pages.at(-1)?.id ?? shown);
  }

  return (
    <div>
      <div role='tablist' aria-label='Pages'>
        {file.pages.map(page => (
          <button
            key={page.id}
            type='button'
            role='tab'
            aria-selected={page.id === shown}
            onClick={() => setShown(page.id)}
          >
            {page.name ?? page.id}
          </button>
        ))}
        <button type='button' onClick={add}>
          Add a page
        </button>
      </div>
      {/* [!mark root:7] [!note A key per page gives each page a canvas of its own.] */}
      <EditorRoot key={shown} store={storeOf(shown)}>
        <FollowLink pages={file} onShow={setShown} />
        <Canvas style={{ height: 420 }} colors='system' pressToPan />
      </EditorRoot>
    </div>
  );
}

// [!mark follow:18]
function FollowLink({
  pages,
  onShow,
}: {
  pages: DiagramFile;
  onShow: (id: string) => void;
}) {
  const store = useDiagramStore();
  const { ids } = useSelection();
  const node = store.getState().doc.nodes.find(n => n.id === ids[0]);
  const target = node?.link ? readPageLink(node.link) : undefined;
  const page = pages.pages.find(p => p.id === target);
  if (!page) return null;
  return (
    <button type='button' onClick={() => onShow(page.id)}>
      Go to {page.name ?? page.id}
    </button>
  );
}
