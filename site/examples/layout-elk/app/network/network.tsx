'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { Canvas, EditorRoot, useCommand } from '@drawsmith/react/edit';
import { useState } from 'react';
import { elkLayout } from '../../lib/elk-layout';

// One list for each set of ELK options, each made once. The keys and
// values are ELK's own, as its reference lists them.
// [!mark list:12]
const ALGORITHMS = {
  stress: [
    elkLayout({
      'elk.algorithm': 'stress',
      'elk.stress.desiredEdgeLength': '160',
    }),
  ],
  radial: [elkLayout({ 'elk.algorithm': 'radial' })],
  mrtree: [
    elkLayout({ 'elk.algorithm': 'mrtree', 'elk.spacing.nodeNode': '40' }),
  ],
};
type Algorithm = keyof typeof ALGORITHMS;

// Machines of a small network, each wired to the one before it.
const LINKS = [
  ['Gateway', 'Router'],
  ['Router', 'Switch A'],
  ['Router', 'Switch B'],
  ['Switch A', 'Web 1'],
  ['Switch A', 'Web 2'],
  ['Switch B', 'Database'],
  ['Switch B', 'Backup'],
] as const;

const NETWORK: DiagramDoc = {
  version: 1,
  nodes: [...new Set(LINKS.flat())].map(label => ({ id: label, label })),
  edges: LINKS.map(([from, to]) => ({
    id: `${from}-${to}`,
    from,
    to,
    toHead: 'none',
  })),
};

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

export function Network() {
  const [editing, setEditing] = useState(false);
  const [algorithm, setAlgorithm] = useState<Algorithm>('stress');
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
        {(Object.keys(ALGORITHMS) as Algorithm[]).map(name => (
          <button
            key={name}
            type='button'
            aria-pressed={algorithm === name}
            onClick={() => setAlgorithm(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {editing ? (
        // [!mark editor:10]
        <EditorRoot
          defaultDoc={NETWORK}
          layouts={ALGORITHMS[algorithm]}
          defaultLayout='custom:elk'
        >
          <div className='mb-2 flex flex-wrap gap-2'>
            <AutoLayoutButton />
          </div>
          <Canvas style={{ height: 440 }} pressToPan />
        </EditorRoot>
      ) : (
        // [!mark viewer:7]
        <Diagram
          doc={NETWORK}
          layouts={ALGORITHMS[algorithm]}
          defaultLayout='custom:elk'
          title='A small network, laid out by ELK'
          style={{ height: 440 }}
        />
      )}
    </div>
  );
}
