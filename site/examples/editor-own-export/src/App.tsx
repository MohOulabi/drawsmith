import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { pngExporter } from '@drawsmith/export/browser';
import { useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import { defaultExporters } from '@/components/lineweight/editor/export-dialog';
import { EDITOR_LABELS } from '@/components/lineweight/editor/labels';
import { ExportPanel } from './export-panel';
import orderFlow from './order-flow.json';

const ORDER_FLOW = coerceDoc(orderFlow).doc;

const exporters = [...defaultExporters(EDITOR_LABELS), pngExporter()];

export default function App({ doc = ORDER_FLOW }: { doc?: DiagramDoc }) {
  const [last, setLast] = useState('Not exported yet');

  return (
    <div style={{ height: 700 }}>
      <Editor
        defaultDoc={doc}
        fileName='Order flow'
        fileState={last}
        exportButton={false} // [!note Your panel takes the bar's place for exporting, so the bar shows no Export button.]
        // [!mark refuse:1] [!note Asked before any file is made, by your panel and by the editor's copy alike.]
        onExport={({ doc, format }) => (format === 'drawio' ? false : doc)}
        // [!mark told:1] [!note Called only once a file has left, never for a preview or a refusal.]
        onExported={made => setLast(`Exported as ${made.exporter}`)}
        pressToPan
      >
        {/* [!note Inside the editor, so the hook reads its diagram, selection and onExport.] */}
        <ExportPanel exporters={exporters} />
      </Editor>
    </div>
  );
}
