import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { connectedCopy, createEditor } from '@drawsmith/react/edit';

// The editing session on one <svg>, with no framework: the code a binding
// for another framework is built on.
export function startEditor(svg: SVGSVGElement, doc: DiagramDoc) {
  const store = createDiagramStore({ doc });
  const session = createEditor(svg, { store, extensions: [connectedCopy] });

  // Later, in place: the connected copy off, and on again.
  const off = () => session.setDefinitions({ extensions: [] });
  const on = () => session.setDefinitions({ extensions: [connectedCopy] });
  return { session, off, on, stop: () => session.destroy() };
}
