'use client';

import {
  Canvas,
  EditorRoot,
  useDoubleClick,
  useNewNodeRequest,
  usePlace,
} from '@drawsmith/react/edit';
import { useCallback, useEffect } from 'react';
import doc from './checkout.drawsmith.json';

// A line dropped on empty canvas asks for a node. This answers with a
// question at once. A menu or a picker would offer a choice first.
function AnswerNewLines() {
  const { request, complete } = useNewNodeRequest();
  useEffect(() => {
    if (request) complete({ shape: 'diamond', label: 'Next?' });
  }, [request, complete]);
  return null;
}

// A double click on empty canvas places a step there, its text field open.
function PlaceOnDoubleClick() {
  const place = usePlace();
  const onDoubleClick = useCallback(
    ({ at }: { at: { x: number; y: number } }) => {
      place.add({ label: '' }, { at, field: true });
    },
    [place]
  );
  useDoubleClick(onDoubleClick);
  return null;
}

// Drag a line from a step's point onto empty canvas, or double click on
// empty canvas.
export function NewNodeRequest() {
  return (
    <EditorRoot defaultDoc={doc}>
      <AnswerNewLines />
      <PlaceOnDoubleClick />
      <Canvas style={{ height: 320 }} pressToPan />
    </EditorRoot>
  );
}
