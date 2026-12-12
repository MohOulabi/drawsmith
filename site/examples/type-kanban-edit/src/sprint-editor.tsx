'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useDoc,
  useHistory,
  useRunCommand,
} from '@drawsmith/react/edit';
import { useState } from 'react';

function Toolbar() {
  const { doc } = useDoc();
  // [!mark columns:3] [!note Each column is a group inside the board, which is the group named board.]
  const columns = (doc.groups ?? []).filter(group => group.group === 'board');
  const [column, setColumn] = useState(columns[0]?.id ?? '');
  const cards = doc.nodes.filter(node => node.group === column);
  const { run } = useRunCommand();
  const { undo, canUndo } = useHistory();

  // [!mark add:3] [!note The column stacks what it holds, so the card needs no place. It goes at the foot.]
  function addCard() {
    run('addNode', { node: { label: 'New card', group: column } });
  }

  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      <select
        value={column}
        onChange={event => setColumn(event.target.value)}
        aria-label='Column'
      >
        {columns.map(group => (
          <option key={group.id} value={group.id}>
            {group.label ?? group.id}
          </option>
        ))}
      </select>
      <button type='button' onClick={addCard}>
        Add a card
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <span>
        {cards.length} {cards.length === 1 ? 'card' : 'cards'} in this column
      </span>
    </div>
  );
}

export function SprintEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    // [!mark editor:4]
    <EditorRoot defaultDoc={initialDoc}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
