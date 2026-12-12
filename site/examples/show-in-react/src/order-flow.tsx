'use client'; // [!mark client] [!note Next.js reads this line and keeps the file in the browser. Vite ignores it.]

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import orderFlow from './order-flow.json';

export function OrderFlow() {
  const [picked, setPicked] = useState('Click a stage or a line.');
  return (
    <div>
      <Diagram
        doc={orderFlow} // [!mark doc] [!note Mermaid text goes in source instead, with nothing else changed.]
        title='Order flow'
        colors='system' // [!mark colors]
        style={{ height: 320 }} // [!mark size] [!note Leave the height out and the diagram is as tall as its drawing needs.]
        // [!mark click:6]
        onNodeClick={(_id, node) => setPicked(`You picked ${node.label}.`)}
        onEdgeClick={(_id, edge) =>
          setPicked(
            `That line runs from ${edge.from} to ${edge.to}${edge.label ? `, labelled ${edge.label}` : ''}.`
          )
        }
      />
      <p style={{ marginTop: 8 }}>{picked}</p>
    </div>
  );
}
