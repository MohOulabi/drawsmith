'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { Canvas, EditorRoot, useCommand } from '@drawsmith/react/edit';
import { useMemo, useState } from 'react';
import { forceLayout } from '../../lib/force-layout';

// Made once, outside any component.
// [!mark list]
const LAYOUTS = [forceLayout({ distance: 170 })];

const FIRST = ['Ana', 'Ben', 'Cleo', 'Dev', 'Eli'];
const MORE = ['Fay', 'Gus', 'Hana'];
const KNOWS = [
  ['Ana', 'Ben'],
  ['Ana', 'Cleo'],
  ['Ben', 'Cleo'],
  ['Cleo', 'Dev'],
  ['Dev', 'Eli'],
  ['Eli', 'Fay'],
  ['Dev', 'Fay'],
  ['Ana', 'Gus'],
  ['Gus', 'Hana'],
  ['Hana', 'Ben'],
] as const;

// The people drawn, and who among them knows whom.
function peopleDoc(people: string[]): DiagramDoc {
  return {
    version: 1,
    nodes: people.map(label => ({ id: label, label, shape: 'round' })),
    edges: KNOWS.filter(
      ([from, to]) => people.includes(from) && people.includes(to)
    ).map(([from, to]) => ({
      id: `${from}-${to}`,
      from,
      to,
      toHead: 'none',
    })),
  };
}

// The editor's own Auto layout, as a button. It runs the layout the
// document gets, which is this one. It must be inside an EditorRoot.
function AutoLayoutButton() {
  const { label, enabled, run } = useCommand('autoLayout');
  return (
    <button type='button' disabled={!enabled} onClick={() => run()}>
      {label}
    </button>
  );
}

export function People() {
  const [editing, setEditing] = useState(false);
  const [people, setPeople] = useState(FIRST);
  const doc = useMemo(() => peopleDoc(people), [people]);
  const next = MORE.find(label => !people.includes(label));
  return (
    <div>
      <div
        className='mb-2 flex flex-wrap gap-2'
        role='toolbar'
        aria-label='Layout'
      >
        <button
          type='button'
          aria-pressed={!editing}
          onClick={() => setEditing(false)}
        >
          Viewer
        </button>
        <button
          type='button'
          aria-pressed={editing}
          onClick={() => setEditing(true)}
        >
          Editor
        </button>
        {!editing && (
          <>
            <button
              type='button'
              disabled={!next}
              onClick={() => next && setPeople([...people, next])}
            >
              Add a person
            </button>
            <button type='button' onClick={() => setPeople(FIRST)}>
              Start again
            </button>
          </>
        )}
      </div>
      {editing ? (
        // [!mark editor:10]
        <EditorRoot
          defaultDoc={doc}
          layouts={LAYOUTS}
          defaultLayout='custom:force'
        >
          <div className='mb-2 flex flex-wrap gap-2'>
            <AutoLayoutButton />
          </div>
          <Canvas style={{ height: 420 }} pressToPan />
        </EditorRoot>
      ) : (
        // [!mark viewer:7]
        <Diagram
          doc={doc}
          layouts={LAYOUTS}
          defaultLayout='custom:force'
          title='Who knows whom, laid out by d3-force'
          style={{ height: 420 }}
        />
      )}
    </div>
  );
}
