'use client';

import type { ShapeDefinition } from '@drawsmith/core';
import { Canvas, EditorRoot, usePlace, useShapes } from '@drawsmith/react/edit';

// A shape of your own: a box with a notch on its left for a line in, and
// two named points on its right for lines out. Outlines are SVG path data
// for a box of w by h, and ports go from 0 to 1 across and down.
const SHAPES: readonly ShapeDefinition[] = [
  {
    name: 'custom:gate',
    size: { w: 140, h: 72 },
    standIn: 'hexagon',
    outline: (w, h) => `M12 0H${w}V${h}H12L0 ${h / 2}Z`,
    ports: [
      { name: 'in', x: 0, y: 0.5, dir: 'left' },
      { name: 'pass', x: 1, y: 0.3, dir: 'right' },
      { name: 'stop', x: 1, y: 0.7, dir: 'right' },
    ],
  },
];

const doc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'request', label: 'Request' },
    { id: 'gate', label: 'Allowed?', shape: 'custom:gate' },
    { id: 'serve', label: 'Serve it' },
    { id: 'deny', label: 'Say no' },
  ],
  edges: [
    { id: 'in', from: 'request', to: 'gate', toPort: 'in' },
    { id: 'pass', from: 'gate', to: 'serve', fromPort: 'pass', label: 'yes' },
    { id: 'stop', from: 'gate', to: 'deny', fromPort: 'stop', label: 'no' },
  ],
};

// A palette drawn from the shapes the editor has: each button shows the
// engine's own preview of the shape and adds one in the middle of the view.
function Palette() {
  const shapes = useShapes().filter(s => s.category === 'custom');
  const place = usePlace();
  return (
    <div className='example-controls' role='toolbar' aria-label='Shapes'>
      {shapes.map(shape => (
        <button
          key={shape.name}
          type='button'
          onClick={() => place.add({ shape: shape.name, label: shape.label })}
        >
          Add a {shape.label}
        </button>
      ))}
    </div>
  );
}

export function OwnShape() {
  return (
    <EditorRoot defaultDoc={doc} shapes={SHAPES}>
      <Palette />
      <Canvas style={{ height: 340 }} />
    </EditorRoot>
  );
}
