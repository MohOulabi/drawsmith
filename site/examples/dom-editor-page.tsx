'use client';

import { useEffect, useRef } from 'react';
import doc from './checkout.drawsmith.json';
import { startEditor } from './dom-editor';

// This site is written in React, so the page needs a component to hold
// the element. Everything that edits is in dom-editor.ts, which has none.
export function DomEditor() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const editor = startEditor(ref.current, doc);
    return editor.stop;
  }, []);
  return (
    <svg
      ref={ref}
      role='application'
      aria-label='Checkout, as an editor'
      style={{ display: 'block', width: '100%', height: 320 }}
    />
  );
}
