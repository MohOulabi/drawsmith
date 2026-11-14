'use client';

import { Editor } from '@/components/editor/editor';
import doc from './checkout.drawsmith.json';

// The registry's editor, copied into a project with the shadcn command
// line. Every region can be replaced or left out: here the minimap is
// left out, to give the canvas room in a docs column.
export function WholeEditor() {
  return (
    <div style={{ height: 560 }}>
      <Editor defaultDoc={doc} minimap={false} />
    </div>
  );
}
