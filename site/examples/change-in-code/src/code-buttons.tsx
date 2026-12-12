'use client';

import { addNode, type DiagramStore, setLocked } from '@drawsmith/core/edit';
import { stepLabel } from '@drawsmith/react/edit';
import { useSyncExternalStore } from 'react';

export function CodeButtons({ store }: { store: DiagramStore }) {
  // [!mark history:2] [!note Reads the store from outside the editor, and renders again when it changes.]
  const read = () => store.getState().history;
  const history = useSyncExternalStore(store.subscribe, read, read);
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark run:15] [!note A command, run as one undo step under the editor's rules, as a person's change would be.] */}
      <button
        type='button'
        onClick={() => store.run(addNode, { node: { label: 'Gift wrap' } })}
      >
        Add a stage
      </button>
      <button
        type='button'
        onClick={() => {
          const ids = store.getState().doc.nodes.map(node => node.id);
          store.run(setLocked, { ids, locked: true });
        }}
      >
        Lock every stage
      </button>
      {/* [!mark apply:8] [!note Ops of your own go round the rules, so this works on a locked stage too.] */}
      <button
        type='button'
        onClick={() =>
          store.apply([{ op: 'update', id: 'cart', set: { label: 'Basket' } }])
        }
      >
        Rename Cart
      </button>
      {/* [!mark undo:3] */}
      <button type='button' onClick={() => store.undo()}>
        Undo
      </button>
      <span role='status'>
        {history.undo[0] ? `Last: ${stepLabel(history.undo[0].name)}` : ''}
      </span>
    </div>
  );
}
