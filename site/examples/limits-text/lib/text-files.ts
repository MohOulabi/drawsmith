import type { DiagramDoc, ShapeDefinition } from '@drawsmith/core';
import { toDrawio } from '@drawsmith/core/drawio/write';
import { toMermaid } from '@drawsmith/core/mermaid/write';

// A shape of your own, with the built-in shape a format with fixed
// shapes writes in its place.
// [!mark stand-in:8]
export const SHAPES: readonly ShapeDefinition[] = [
  {
    name: 'custom:gate',
    size: { w: 150, h: 72 },
    outline: (w, h) => `M14 0H${w}V${h}H14L0 ${h / 2}Z`,
    standIn: 'diamond',
  },
];

// Mermaid text to share, with the document kept beside it: the text holds
// what Mermaid can say, the JSON holds everything.
// [!mark mermaid:8]
export function mermaidWithTheDocument(doc: DiagramDoc) {
  const written = toMermaid(doc, { type: 'flowchart', shapes: SHAPES });
  return {
    mermaid: written.text,
    // [!note Keep this where the diagram is edited. Read back, the text alone gives a plainer diagram.]
    json: JSON.stringify(doc),
    // [!note Each code once, such as dropped or stand-in, for what the text leaves out.]
    leftOut: [...new Set(written.warnings.map(w => w.code))],
  };
}

// A draw.io file with your shapes written as their stand-ins.
// [!mark drawio:7]
export async function drawioWithStandIns(doc: DiagramDoc) {
  const written = await toDrawio(doc, { shapes: SHAPES });
  return {
    drawio: written.text,
    leftOut: [...new Set(written.warnings.map(w => w.code))],
  };
}
