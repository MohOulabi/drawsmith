'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { Canvas, EditorRoot, useCommand } from '@drawsmith/react/edit';
import { useMemo, useState } from 'react';
import { dagreLayout } from '../../lib/dagre-layout';

// Each list is made once, outside any component. dagre's own options go
// to the function that makes the layout.
// [!mark list:4]
const SPACINGS = {
  close: [dagreLayout({ ranksep: 40, nodesep: 30 })],
  wide: [dagreLayout({ ranksep: 90, nodesep: 70 })],
};

const FIRST = ['Web', 'API', 'Orders', 'Billing', 'Queue'];
const MORE = ['Search', 'Mail', 'Audit'];
const CALLS: [from: string, to: string, label?: string][] = [
  ['Web', 'API', 'calls'],
  ['API', 'Orders'],
  ['API', 'Search'],
  ['Orders', 'Billing', 'charges'],
  ['Orders', 'Queue'],
  ['Billing', 'Queue'],
  ['Queue', 'Mail'],
  ['Mail', 'Web', 'link'],
  ['Billing', 'Audit'],
];

// The services drawn, and the calls between those of them that are.
function servicesDoc(services: string[]): DiagramDoc {
  return {
    version: 1,
    nodes: services.map(label => ({ id: label, label })),
    edges: CALLS.filter(
      ([from, to]) => services.includes(from) && services.includes(to)
    ).map(([from, to, label]) => ({
      id: `${from}-${to}`,
      from,
      to,
      ...(label ? { label } : {}),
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

export function Services() {
  const [editing, setEditing] = useState(false);
  const [spacing, setSpacing] = useState<keyof typeof SPACINGS>('close');
  const [services, setServices] = useState(FIRST);
  const doc = useMemo(() => servicesDoc(services), [services]);
  const next = MORE.find(label => !services.includes(label));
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
          aria-pressed={spacing === 'wide'}
          onClick={() => setSpacing(spacing === 'wide' ? 'close' : 'wide')}
        >
          Wide spacing
        </button>
        {!editing && (
          <button
            type='button'
            disabled={!next}
            onClick={() => next && setServices([...services, next])}
          >
            Add a service
          </button>
        )}
      </div>
      {editing ? (
        // The editor takes the same two props. Its Auto layout runs dagre.
        // [!mark editor:10]
        <EditorRoot
          defaultDoc={doc}
          layouts={SPACINGS[spacing]}
          defaultLayout='custom:dagre'
        >
          <div className='mb-2 flex flex-wrap gap-2'>
            <AutoLayoutButton />
          </div>
          <Canvas style={{ height: 420 }} pressToPan />
        </EditorRoot>
      ) : (
        // No document here names a layout, so each gets dagre.
        // [!mark viewer:7]
        <Diagram
          doc={doc}
          layouts={SPACINGS[spacing]}
          defaultLayout='custom:dagre'
          title='Services of a shop, laid out by dagre'
          style={{ height: 420 }}
        />
      )}
    </div>
  );
}
