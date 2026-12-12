import type { DiagramDoc } from '@drawsmith/core';
import { type FormEvent, Suspense, use, useState } from 'react';
import { DiagramEditor } from './diagram-editor';

// [!mark ask:7] [!note One request to your server. A server that cannot answer stops the app, so a failed read is never saved over.]
async function ask<T>(address: string): Promise<T> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address} could not be read.`);
  return response.json();
}

const listDiagrams = () => ask<string[]>('/api/diagrams');
const readDiagram = (id: string) => ask<DiagramDoc>(`/api/diagrams/${id}`);

/** The diagram open now: its id, and the request that reads it. */
interface Opened {
  id: string;
  doc: Promise<DiagramDoc>;
}

const firstList = listDiagrams(); // [!note Asked once, when the app loads.]

export default function App() {
  const [list, setList] = useState(firstList);
  const [opened, setOpened] = useState<Opened | null>(null);

  // [!mark open:4] [!note Each request is made in the click, never while rendering, so a render never asks twice.]
  function open(id: string) {
    setOpened({ id, doc: readDiagram(id) });
  }

  function backToList() {
    setList(listDiagrams());
    setOpened(null);
  }

  function openNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = new FormData(event.currentTarget).get('id');
    if (typeof id === 'string' && id) open(id);
  }

  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      {opened ? (
        <>
          <button type='button' onClick={backToList}>
            All diagrams
          </button>
          <h1 className='my-4 text-2xl font-semibold'>{opened.id}</h1>
          <Suspense fallback={<p>Opening the diagram…</p>}>
            {/* [!mark key] [!note A new key gives each diagram an editor of its own, with its own history.] */}
            <SavedEditor key={opened.id} opened={opened} />
          </Suspense>
        </>
      ) : (
        <>
          <h1 className='mb-4 text-2xl font-semibold'>Diagrams</h1>
          <Suspense fallback={<p>Listing the diagrams…</p>}>
            <DiagramList list={list} open={open} />
          </Suspense>
          <form onSubmit={openNew} className='mt-4 flex gap-2'>
            <label>
              New diagram{' '}
              <input name='id' required pattern='[a-z0-9\-]{1,64}' />
            </label>
            <button type='submit'>Open</button>
          </form>
        </>
      )}
    </main>
  );
}

// [!mark list:14]
function DiagramList({
  list,
  open,
}: {
  list: Promise<string[]>;
  open: (id: string) => void;
}) {
  return (
    <ul>
      {use(list).map(id => (
        <li key={id}>
          <button type='button' onClick={() => open(id)}>
            {id}
          </button>
        </li>
      ))}
    </ul>
  );
}

function SavedEditor({ opened }: { opened: Opened }) {
  // [!mark use] [!note Waits for the diagram inside Suspense, then the editor opens with it.]
  const doc = use(opened.doc);
  return <DiagramEditor id={opened.id} initialDoc={doc} />;
}
