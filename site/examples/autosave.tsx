'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useEffect, useState } from 'react';
import checkout from './checkout.drawsmith.json';

const KEY = 'drawsmith-docs-autosave';

/** What was saved in this browser, or the sample. Storage can be off. */
function load(): unknown {
  try {
    const saved = localStorage.getItem(KEY);
    return saved ? JSON.parse(saved) : checkout;
  } catch {
    return checkout;
  }
}

// The page keeps the document: `doc` in, `onChange` out, saved a moment
// after the last change. Reload the page and your edits are still here.
export function Autosave() {
  const [doc, setDoc] = useState<unknown>(checkout);
  const [saved, setSaved] = useState('');
  useEffect(() => setDoc(load()), []);
  useEffect(() => {
    if (doc === checkout) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(doc));
        setSaved('Saved in this browser.');
      } catch {
        setSaved('This browser keeps nothing.');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [doc]);
  return (
    <div>
      <EditorRoot doc={doc} onChange={(next: DiagramDoc) => setDoc(next)}>
        <Canvas style={{ height: 300 }} />
      </EditorRoot>
      <p role='status' className='example-readout'>
        {saved}
      </p>
    </div>
  );
}
