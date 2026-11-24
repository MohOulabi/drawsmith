'use client';

import { combineIcons } from '@drawsmith/core/svg';
import { builtinIconSet } from '@drawsmith/icons/all';
import { svgIconSet } from '@drawsmith/icons/svg';
import { Editor } from '@/components/editor/editor';
import doc from './checkout.drawsmith.json';

// Two icons of the host's own, as SVG text. In a project these are files,
// imported as text.
const acme = svgIconSet(
  {
    till: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 10h16v10H4z"/><path d="M8 10V4h8v6"/><path d="M9 15h6"/></svg>',
    parcel:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/></svg>',
  },
  { prefix: 'acme', label: 'Acme' }
);

// The editor draws with the built-in icons unless it is given others.
// Here it is given both, and the picker lists each set apart.
const icons = combineIcons([builtinIconSet, acme]);

export function EditorIcons() {
  return (
    <div style={{ height: 560 }}>
      <Editor defaultDoc={doc} icons={icons} minimap={false} />
    </div>
  );
}
