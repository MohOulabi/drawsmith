'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useMemo, useState } from 'react';
import { tidyTreeLayout } from '../../lib/tidy-tree-layout';

// Each list is made once, outside any component.
// [!mark list:4]
const KINDS = {
  tree: [tidyTreeLayout()],
  cluster: [tidyTreeLayout({ kind: 'cluster' })],
};

// Each person and who they report to.
const TEAM: [name: string, lead?: string][] = [
  ['Lead'],
  ['Design', 'Lead'],
  ['Build', 'Lead'],
  ['Support', 'Lead'],
  ['Research', 'Design'],
  ['Web', 'Build'],
  ['Apps', 'Build'],
];
const MORE: [name: string, lead: string][] = [
  ['Brand', 'Design'],
  ['Data', 'Build'],
  ['Help desk', 'Support'],
];

function teamDoc(
  people: [name: string, lead?: string][],
  across: boolean
): DiagramDoc {
  return {
    version: 1,
    // Only org charts get the tree here. See `defaultLayout` below.
    kind: 'org',
    nodes: people.map(([name]) => ({ id: name, label: name })),
    edges: [
      ...people.flatMap(([name, lead]) =>
        lead ? [{ id: `${lead}-${name}`, from: lead, to: name }] : []
      ),
      // A line that is no branch of the tree: Research also works with Web.
      ...(across
        ? [{ id: 'across', from: 'Research', to: 'Web', dash: true }]
        : []),
    ],
  };
}

export function Team() {
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<keyof typeof KINDS>('tree');
  const [people, setPeople] = useState(TEAM);
  const [across, setAcross] = useState(false);
  const [said, setSaid] = useState('');
  const doc = useMemo(() => teamDoc(people, across), [people, across]);
  const next = MORE.find(([name]) => !people.some(p => p[0] === name));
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
        <button
          type='button'
          aria-pressed={kind === 'cluster'}
          onClick={() => setKind(kind === 'cluster' ? 'tree' : 'cluster')}
        >
          Leaves in one row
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
            <button
              type='button'
              aria-pressed={across}
              onClick={() => setAcross(!across)}
            >
              A line across
            </button>
          </>
        )}
      </div>
      {editing ? (
        // [!mark editor:7]
        <EditorRoot
          defaultDoc={doc}
          layouts={KINDS[kind]}
          defaultLayout={{ org: 'custom:tidy-tree' }}
        >
          <Canvas style={{ height: 380 }} pressToPan />
        </EditorRoot>
      ) : (
        <>
          {/* [!mark viewer:16] */}
          <Diagram
            doc={doc}
            layouts={KINDS[kind]}
            // By kind of diagram: an org chart gets the tree, and every
            // other kind keeps the layout it would have had.
            defaultLayout={{ org: 'custom:tidy-tree' }}
            title='A team, laid out by d3-hierarchy'
            style={{ height: 380 }}
            // What the layout said in `notes` arrives among the warnings.
            onStateChange={state =>
              setSaid(
                state.warnings.find(w => w.code === 'custom-layout-note')
                  ?.message ?? ''
              )
            }
          />
          <p className='self-center text-sm tabular-nums' role='status'>
            {said || 'The layout had nothing to say.'}
          </p>
        </>
      )}
    </div>
  );
}
