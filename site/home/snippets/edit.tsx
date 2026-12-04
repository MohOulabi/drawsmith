import type { DiagramDoc } from '@drawsmith/core';
import { Editor } from '@/components/lineweight/editor/editor';

export function RefundEditor({
  doc,
  save,
}: {
  doc: DiagramDoc;
  save: (doc: DiagramDoc) => void;
}) {
  return (
    <div style={{ height: 560 }}>
      <Editor defaultDoc={doc} onChange={next => save(next)} />
    </div>
  );
}
