'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import doc from './turned-nodes.drawsmith.json';

// Nodes turned by their `angle`, in an editor. Select one and drag the
// round handle off its top right corner: it turns about its middle and its
// lines follow. The fork bar keeps its angle but is drawn upright.
export function TurnedNodes() {
  return (
    <EditorRoot defaultDoc={doc}>
      <Canvas style={{ height: 420 }} />
    </EditorRoot>
  );
}
