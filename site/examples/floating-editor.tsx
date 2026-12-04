'use client';

import { Editor } from '@/components/lineweight/editor/editor';
import doc from './checkout.drawsmith.json';

// The ready-made editor with its two floating parts turned on: a bar of
// actions above the selection, and a card beside what the pointer rests
// on. Alt+F10 takes the keyboard to them from the canvas.
export function FloatingEditor() {
  return (
    <div style={{ height: 700 }}>
      <Editor
        defaultDoc={doc}
        minimap={false}
        selectionBar
        hoverCard
        compact
        pressToPan
      />
    </div>
  );
}
