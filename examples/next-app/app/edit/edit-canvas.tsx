'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Canvas, EditorRoot, useDoc } from '@drawsmith/react/edit';

/** Where each node is, for the check to read. */
function Places({ name }: { name: string }) {
  const { doc } = useDoc();
  return (
    <p
      className='status'
      data-places={name}
      data-value={JSON.stringify(doc.nodes.map(n => [n.id, n.x, n.y]))}
    >
      {doc.nodes.length} nodes
    </p>
  );
}

export function EditCanvas({
  doc,
  name,
  className,
}: {
  doc: DiagramDoc;
  name: string;
  className: string;
}) {
  return (
    <EditorRoot defaultDoc={doc}>
      <Canvas className={className} title={`Order flow (${name})`} />
      <Places name={name} />
    </EditorRoot>
  );
}
