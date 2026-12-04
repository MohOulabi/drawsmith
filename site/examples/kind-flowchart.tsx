'use client';

import { fromMermaid } from '@drawsmith/core/mermaid';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';

export const source = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|Card| card[Take the payment]
  pay -->|Later| invoice[Send an invoice]
  card --> pack[Pack the order]
  invoice --> pack
  pack --> ship([Ship it])`;

// Mermaid read once into a document, then edited on a canvas, which lays
// it out the first time it draws it.
const read = fromMermaid(source);
const doc = read.status === 'ok' ? read.doc : undefined;

export function FlowchartKind() {
  return (
    <EditorRoot defaultDoc={doc}>
      <Canvas style={{ height: 440 }} pressToPan />
    </EditorRoot>
  );
}
