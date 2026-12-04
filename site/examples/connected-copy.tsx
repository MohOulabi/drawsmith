'use client';

import {
  Canvas,
  connectedCopy,
  type EditorExtension,
  EditorRoot,
} from '@drawsmith/react/edit';
import doc from './checkout.drawsmith.json';

// One array for the editor's life: a changed list reaches the running
// editor in place, so a new one each render would only be checked again.
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

// Hover a step, then click one of the points on its sides: a copy of the
// step is added beyond that side, connected, with its text field open.
export function ConnectedCopy() {
  return (
    <EditorRoot defaultDoc={doc} extensions={EXTENSIONS}>
      <Canvas style={{ height: 320 }} pressToPan />
    </EditorRoot>
  );
}
