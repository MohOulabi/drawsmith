'use client';

import { type Exporter, useExport } from '@drawsmith/react/edit';
import { useState } from 'react';

// [!mark offers:2] [!note The formats in force for this diagram, as data: each one's id, label, extension and the inputs it asks for.]
export function ExportPanel({ exporters }: { exporters: Exporter[] }) {
  const exporting = useExport(exporters);
  const [chosen, setChosen] = useState('json');
  const [said, setSaid] = useState('');

  // [!mark run:20]
  async function download() {
    // [!note Goes through the editor's onExport, as the editor's own dialog does, and never throws.]
    const outcome = await exporting.run(chosen, { scope: 'diagram' });
    if (outcome.status !== 'made') {
      setSaid(
        outcome.status === 'refused'
          ? 'This app does not let that format out.'
          : 'It could not be made.'
      );
      return;
    }
    const offer = exporting.exporters.find(e => e.id === chosen);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([outcome.content]));
    link.download = `order-flow.${offer?.extension ?? 'txt'}`;
    link.click();
    URL.revokeObjectURL(link.href);
    exporting.exported(outcome); // [!note Tells the editor the file left, which calls its onExported.]
    setSaid('');
  }

  return (
    <div
      style={{
        position: 'absolute',
        insetInlineStart: 12,
        bottom: 12,
        zIndex: 10,
        display: 'flex',
        gap: 8,
        padding: 8,
        alignItems: 'center',
        background: 'var(--lw-ground-raised, white)',
      }}
    >
      <select
        aria-label='Format'
        value={chosen}
        onChange={event => setChosen(event.target.value)}
      >
        {exporting.exporters.map(offer => (
          <option key={offer.id} value={offer.id}>
            {offer.label}
          </option>
        ))}
      </select>
      <button type='button' onClick={download}>
        Download
      </button>
      <output>{said}</output>
    </div>
  );
}
