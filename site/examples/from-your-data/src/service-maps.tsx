import { Diagram } from '@drawsmith/react';
import type { ServiceRow } from './services-api';
import { servicesToDiagram } from './to-diagram';

export function ServiceMaps({
  rows,
  positions,
}: {
  rows: ServiceRow[];
  positions: Record<string, { x: number; y: number }>;
}) {
  return (
    <>
      <h2>Laid out for you</h2>
      {/* [!mark fresh:5] */}
      <Diagram
        doc={servicesToDiagram(rows)}
        title='Our services'
        colors='system'
      />
      <h2>Where you placed them</h2>
      {/* [!mark kept:5] */}
      <Diagram
        doc={servicesToDiagram(rows, positions)}
        title='Our services, as placed'
        colors='system'
      />
    </>
  );
}
