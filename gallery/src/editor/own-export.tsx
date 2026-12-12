/* `?ownexport`: an export panel of the host's own, built on `useExport`,
   which the bar's Export button opens in place of the editor's dialog.
   It lists the exporters in force, makes the chosen one's file through the
   editor's `onExport` and, on Save, tells the editor it left. */

import {
  type Exporter,
  type ExportOutcome,
  useExport,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { Button } from '@/components/ui/button';

/** The panel, shown while `open`; `onClose` hides it. */
export function OwnExport({
  exporters,
  open,
  onClose,
}: {
  exporters: readonly Exporter[];
  open: boolean;
  onClose(): void;
}): React.JSX.Element | null {
  const exporting = useExport(exporters);
  const [chosen, setChosen] = React.useState('json');
  const [out, setOut] = React.useState<ExportOutcome | null>(null);
  const [busy, setBusy] = React.useState(false);
  if (!open) return null;
  const make = async () => {
    setBusy(true);
    setOut(await exporting.run(chosen, { scope: 'diagram' }));
    setBusy(false);
  };
  return (
    <section
      data-host='own-export'
      aria-label='Export'
      data-busy={busy ? '' : undefined}
      className='fixed inset-x-4 top-16 z-50 grid gap-2 rounded-soft border border-rule bg-ground-raised p-3 text-ui text-ink'
    >
      <fieldset className='flex flex-wrap gap-3'>
        <legend className='text-meta font-[650]'>Format</legend>
        {exporting.exporters.map(e => (
          <label key={e.id} className='flex items-center gap-1'>
            <input
              type='radio'
              name='own-export-format'
              value={e.id}
              data-own-format={e.id}
              data-grade={e.grade}
              data-options={e.options.join(' ')}
              data-inputs={e.inputs.map(i => i.id).join(' ')}
              checked={chosen === e.id}
              onChange={() => {
                setChosen(e.id);
                setOut(null);
              }}
            />
            {e.label}
          </label>
        ))}
      </fieldset>
      <div className='flex gap-2'>
        <Button data-action='own-make' onClick={make}>
          Make
        </Button>
        <Button
          data-action='own-save'
          disabled={out?.status !== 'made'}
          onClick={() => {
            if (out?.status === 'made') exporting.exported(out);
          }}
        >
          Save
        </Button>
        <Button variant='plain' data-action='own-close' onClick={onClose}>
          Close
        </Button>
      </div>
      <output data-slot='own-status' data-status={out?.status ?? ''}>
        {out?.status ?? ''}
      </output>
      <pre
        data-slot='own-text'
        data-rows={
          out?.status === 'made'
            ? out.rows.map(r => `${r.id}=${r.value}`).join(' ')
            : ''
        }
        className='max-h-40 overflow-auto font-code text-[0.75rem]'
      >
        {out?.status === 'made' && typeof out.content === 'string'
          ? out.content
          : ''}
      </pre>
    </section>
  );
}
