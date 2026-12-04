'use client';

import type { PortClickRequest } from '@drawsmith/react/edit';
import { Canvas, EditorRoot, useEditorSession } from '@drawsmith/react/edit';
import { useEffect, useState } from 'react';
import doc from './checkout.drawsmith.json';

const CHOICES = [
  { shape: 'rect', label: 'A step' },
  { shape: 'diamond', label: 'A question' },
  { shape: 'stadium', label: 'An end' },
] as const;

// A click on a connection point opens a small menu there, and the shape
// chosen is added beyond that side, connected, as one undo step.
function Picker() {
  const session = useEditorSession();
  const [click, setClick] = useState<PortClickRequest | null>(null);
  useEffect(() => session?.onPortClick(setClick), [session]);
  if (!session || !click) return null;
  const choose = (shape: string) => {
    session.perform({
      type: 'command',
      name: 'addConnectedNode',
      args: {
        id: click.from.id,
        side: click.side,
        fromPort: click.from.port,
        node: { shape },
      },
    });
    setClick(null);
  };
  return (
    <div
      role='menu'
      aria-label='Add a connected node'
      className='example-menu'
      style={{ position: 'fixed', left: click.client.x, top: click.client.y }}
      onKeyDown={event => {
        if (event.key === 'Escape') setClick(null);
      }}
    >
      {CHOICES.map(choice => (
        <button
          key={choice.shape}
          type='button'
          role='menuitem'
          onClick={() => choose(choice.shape)}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}

export function PortClickPicker() {
  return (
    <EditorRoot defaultDoc={doc}>
      <Canvas style={{ height: 320 }} pressToPan />
      <Picker />
    </EditorRoot>
  );
}
