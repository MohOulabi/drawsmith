import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { pngExporter } from '@drawsmith/export/browser';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import type { ExportSettings } from '@/components/lineweight/editor/export-dialog';
import { nodeListExporter } from './node-list-exporter';
import orderFlow from './order-flow.json';

const ORDER_FLOW = coerceDoc(orderFlow).doc;

// [!mark settings:5] [!note The choices belong to the person exporting, so they live in the browser, never in the diagram.]
function keptSettings(): ExportSettings | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  const text = localStorage.getItem('export-settings');
  return text ? JSON.parse(text) : undefined;
}

export default function App({ doc = ORDER_FLOW }: { doc?: DiagramDoc }) {
  const [state, setState] = useState('Saved');
  const [exportSettings, setExportSettings] = useState(keptSettings);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function save(changed: DiagramDoc) {
    setState('Saving');

    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(changed),
        });
        setState(response.ok ? 'Saved' : 'Not saved');
      } catch {
        setState('Not saved');
      }
    }, 500);
  }

  return (
    <div style={{ height: 700 }}>
      <Editor
        defaultDoc={doc}
        onChange={(changed, { source }) => {
          if (source !== 'layout') save(changed);
        }}
        fileName='Order flow'
        fileState={state}
        // [!mark exporters:1] [!note The dialog's own formats first, then yours, in the order the dialog lists them.]
        exporters={defaults => [...defaults, pngExporter(), nodeListExporter]}
        // [!mark keep:5] [!note Called each time a choice in the dialog changes. Without the pair the dialog keeps its choices while the editor is open.]
        exportSettings={exportSettings}
        onExportSettingsChange={settings => {
          localStorage.setItem('export-settings', JSON.stringify(settings));
          setExportSettings(settings);
        }}
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </div>
  );
}
