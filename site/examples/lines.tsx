'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import doc from './lines.drawsmith.json';

// Lines of each kind, in an editor: select one to see its handles. Drag a
// bend or the middle of a stretch, slide an end along its side, or drag a
// label. Alt+Shift+R gives a line back to the router.
export function Lines() {
  return (
    <EditorRoot defaultDoc={doc}>
      <Canvas style={{ height: 380 }} />
    </EditorRoot>
  );
}
