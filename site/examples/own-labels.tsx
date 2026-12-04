'use client';

import { Canvas, EditorRoot, type Labels } from '@drawsmith/react/edit';
import doc from './checkout.drawsmith.json';

// Any part of the editor's dictionary, over the defaults: the canvas's
// name, and what it says when the selection changes, in words of your
// own. Strings with counts are functions.
const LABELS: Partial<Labels> = {
  canvas: 'Checkout flow, editable',
};

export function OwnLabels() {
  return (
    <EditorRoot defaultDoc={doc} labels={LABELS}>
      <Canvas style={{ height: 280 }} pressToPan />
    </EditorRoot>
  );
}
