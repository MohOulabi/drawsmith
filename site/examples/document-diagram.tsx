'use client';

import { Diagram } from '@drawsmith/react';
import doc from './checkout.drawsmith.json';

// The product's own document: JSON a program can write and read back,
// with colours, shapes and, once saved from an editor, every position.
export function DocumentDiagram() {
  return <Diagram doc={doc} title='Checkout' />;
}
