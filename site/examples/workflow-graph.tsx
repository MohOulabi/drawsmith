'use client';

import { coerceDoc } from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';
import { Diagram } from '@drawsmith/react';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useMemo, useState } from 'react';
import { STEP_SHAPES, WORKFLOW_THEME } from './workflow-setup';

// The drawing read as a graph: what starts it, what ends it, an order to
// walk it in, and each step's lines out by the output they leave by.
export function WorkflowGraph() {
  const [doc] = useState(() => coerceDoc(sampleWorkflow('en')).doc);
  const graph = useMemo(() => readGraph(doc), [doc]);
  const name = (id: string): string =>
    doc.nodes.find(n => n.id === id)?.label ?? id;
  return (
    <div className='workflow-builder'>
      <Diagram
        doc={doc}
        shapes={STEP_SHAPES}
        theme={WORKFLOW_THEME}
        title='An order workflow'
      />
      <dl className='graph-facts'>
        <dt>Starts</dt>
        <dd>{graph.starts.map(name).join(', ')}</dd>
        <dt>Ends</dt>
        <dd>{graph.ends.map(name).join(', ')}</dd>
        <dt>Reached by no start</dt>
        <dd>{graph.unreachable.map(name).join(', ') || 'nothing'}</dd>
        <dt>Lines that close a loop</dt>
        <dd>{graph.closing.length || 'none'}</dd>
        <dt>An order to walk</dt>
        <dd>{graph.order.map(name).join(' then ')}</dd>
      </dl>
      <ul className='graph-outputs'>
        {graph.order.map(id => (
          <li key={id}>
            <b>{name(id)}</b>
            {graph.outgoing(id).length
              ? graph
                  .outgoing(id)
                  .map(
                    link =>
                      ` by ${link.port ?? 'its side'} to ${name(link.node)}`
                  )
                  .join(',')
              : ' ends the run'}
          </li>
        ))}
      </ul>
    </div>
  );
}
