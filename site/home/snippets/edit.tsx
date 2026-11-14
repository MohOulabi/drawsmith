import type { DiagramDoc } from '@drawsmith/core';
import { Editor } from '@/components/editor/editor';

export function RefundEditor({
  doc,
  save,
}: {
  doc: DiagramDoc;
  save: (doc: DiagramDoc) => void;
}) {
  return <Editor defaultDoc={doc} onChange={next => save(next)} />;
}
